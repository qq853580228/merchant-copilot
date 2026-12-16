package com.merchantcopilot.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.merchantcopilot.dto.MessageAttachment;
import com.merchantcopilot.exception.ChatRequestException;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.poi.hssf.usermodel.HSSFWorkbook;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.apache.poi.xwpf.extractor.XWPFWordExtractor;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * 附件本地存储：图片保存原始文件，文档额外提取纯文本供模型读取。
 * 文件名由服务端生成，避免路径穿越；失败时返回可直接展示的中文提示。
 */
@Service
public class FileStorageService {

    private static final long MAX_IMAGE_BYTES = 5L * 1024 * 1024;
    private static final long MAX_DOCUMENT_BYTES = 15L * 1024 * 1024;
    private static final int MAX_DOCUMENT_CHARS = 12_000;

    private static final Set<String> IMAGE_TYPES = Set.of(
            "image/png", "image/jpeg", "image/webp", "image/gif");
    private static final Map<String, String> IMAGE_EXTENSIONS = Map.of(
            "image/png", "png",
            "image/jpeg", "jpg",
            "image/webp", "webp",
            "image/gif", "gif");
    private static final Map<String, String> IMAGE_TYPE_BY_EXTENSION = Map.of(
            "png", "image/png",
            "jpg", "image/jpeg",
            "jpeg", "image/jpeg",
            "webp", "image/webp",
            "gif", "image/gif");

    private static final Map<String, String> DOCUMENT_TYPE_BY_EXTENSION = Map.of(
            "pdf", "application/pdf",
            "docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "xls", "application/vnd.ms-excel",
            "csv", "text/csv");
    private static final Map<String, String> DOCUMENT_EXTENSION_BY_TYPE = Map.of(
            "application/pdf", "pdf",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx",
            "application/vnd.ms-excel", "xls",
            "text/csv", "csv",
            "application/csv", "csv");
    private static final ObjectMapper MAPPER = JsonMapper.builder().findAndAddModules().build();

    private final Path root;

    public FileStorageService(@Value("${app.upload.dir:./data/uploads}") String directory) {
        this.root = Paths.get(directory).toAbsolutePath().normalize();
        try {
            Files.createDirectories(root);
        } catch (IOException exception) {
            throw new IllegalStateException("无法创建上传目录: " + root, exception);
        }
    }

    public MessageAttachment store(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new ChatRequestException("请选择要上传的文件");
        }
        String contentType = normalizeContentType(file.getContentType());
        String extension = extensionOf(file.getOriginalFilename());
        String fileName = sanitizeName(file.getOriginalFilename(), "attachment");

        String imageType = IMAGE_TYPES.contains(contentType)
                ? contentType
                : IMAGE_TYPE_BY_EXTENSION.get(extension);
        if (imageType != null) {
            return storeImage(file, imageType, fileName);
        }

        if ("doc".equals(extension) || "application/msword".equals(contentType)) {
            throw new ChatRequestException("暂不支持 .doc 格式，请另存为 .docx 后重试");
        }

        String documentType = resolveDocumentType(contentType, extension);
        if (documentType != null) {
            return storeDocument(file, documentType, fileName);
        }
        throw new ChatRequestException("仅支持图片（PNG/JPEG/WebP/GIF）或文档（PDF/Word/Excel/CSV）");
    }

    public Optional<MessageAttachment> describe(String id) {
        return readMeta(id).map(meta -> new MessageAttachment(
                id, url(id), meta.fileName(), meta.contentType(), meta.size(), kindOf(meta)));
    }

    public Optional<StoredFile> load(String id) {
        return readMeta(id).flatMap(meta -> {
            Path path = root.resolve(meta.storedName());
            try {
                return Optional.of(new StoredFile(Files.readAllBytes(path), meta.contentType(),
                        meta.fileName(), kindOf(meta)));
            } catch (IOException exception) {
                return Optional.empty();
            }
        });
    }

    /** 文档转 PDF 预览的缓存路径（与原文件同目录，形如 {uuid}.preview.pdf）；非文档返回空 */
    public Optional<Path> previewCacheFile(String id) {
        return readMeta(id)
                .filter(meta -> MessageAttachment.KIND_DOCUMENT.equals(kindOf(meta)))
                .map(meta -> root.resolve(id + ".preview.pdf"));
    }

    /** 文档提取出的纯文本，图片返回空 */
    public Optional<String> loadText(String id) {
        return readMeta(id).flatMap(meta -> {
            if (!MessageAttachment.KIND_DOCUMENT.equals(kindOf(meta)) || meta.textName() == null) {
                return Optional.empty();
            }
            try {
                return Optional.of(Files.readString(root.resolve(meta.textName()), StandardCharsets.UTF_8));
            } catch (IOException exception) {
                return Optional.empty();
            }
        });
    }

    private MessageAttachment storeImage(MultipartFile file, String contentType, String fileName) {
        if (file.getSize() > MAX_IMAGE_BYTES) {
            throw new ChatRequestException("图片大小不能超过 5MB");
        }
        String id = UUID.randomUUID().toString();
        String storedName = id + "." + IMAGE_EXTENSIONS.get(contentType);
        try (var input = file.getInputStream()) {
            Files.copy(input, root.resolve(storedName));
            writeMeta(id, new StoredMeta(storedName, fileName, contentType, file.getSize(),
                    MessageAttachment.KIND_IMAGE, null));
        } catch (IOException exception) {
            throw new ChatRequestException("图片保存失败，请稍后重试");
        }
        return new MessageAttachment(id, url(id), fileName, contentType, file.getSize(),
                MessageAttachment.KIND_IMAGE);
    }

    private MessageAttachment storeDocument(MultipartFile file, String contentType, String fileName) {
        if (file.getSize() > MAX_DOCUMENT_BYTES) {
            throw new ChatRequestException("文档大小不能超过 15MB");
        }
        String extension = DOCUMENT_EXTENSION_BY_TYPE.getOrDefault(contentType, "txt");
        byte[] data;
        try {
            data = file.getBytes();
        } catch (IOException exception) {
            throw new ChatRequestException("文件读取失败，请稍后重试");
        }

        String text;
        try {
            text = normalizeAndTruncate(extractText(extension, data));
        } catch (Exception exception) {
            throw new ChatRequestException("文件解析失败，请确认文件未加密或损坏后重试");
        }
        if (text.isBlank()) {
            throw new ChatRequestException("未能从文件中解析出文本内容");
        }

        String id = UUID.randomUUID().toString();
        String storedName = id + "." + extension;
        String textName = id + ".txt";
        try {
            Files.write(root.resolve(storedName), data);
            Files.writeString(root.resolve(textName), text, StandardCharsets.UTF_8);
            writeMeta(id, new StoredMeta(storedName, fileName, contentType, file.getSize(),
                    MessageAttachment.KIND_DOCUMENT, textName));
        } catch (IOException exception) {
            throw new ChatRequestException("文件保存失败，请稍后重试");
        }
        return new MessageAttachment(id, url(id), fileName, contentType, file.getSize(),
                MessageAttachment.KIND_DOCUMENT);
    }

    private void writeMeta(String id, StoredMeta meta) throws IOException {
        Files.write(root.resolve(id + ".json"), MAPPER.writeValueAsBytes(meta));
    }

    private static String extractText(String extension, byte[] data) throws Exception {
        return switch (extension) {
            case "pdf" -> extractPdf(data);
            case "docx" -> extractDocx(data);
            case "xlsx" -> extractWorkbook(data, false);
            case "xls" -> extractWorkbook(data, true);
            case "csv" -> decodeText(data);
            default -> throw new IllegalArgumentException("unsupported document type: " + extension);
        };
    }

    private static String extractPdf(byte[] data) throws IOException {
        try (PDDocument document = Loader.loadPDF(data)) {
            return new PDFTextStripper().getText(document);
        }
    }

    private static String extractDocx(byte[] data) throws IOException {
        try (XWPFDocument document = new XWPFDocument(new ByteArrayInputStream(data))) {
            return new XWPFWordExtractor(document).getText();
        }
    }

    private static String extractWorkbook(byte[] data, boolean legacyXls) throws IOException {
        try (Workbook workbook = legacyXls
                ? new HSSFWorkbook(new ByteArrayInputStream(data))
                : new XSSFWorkbook(new ByteArrayInputStream(data))) {
            DataFormatter formatter = new DataFormatter(Locale.CHINA);
            StringBuilder text = new StringBuilder();
            outer:
            for (Sheet sheet : workbook) {
                text.append("【工作表：").append(sheet.getSheetName()).append("】\n");
                for (Row row : sheet) {
                    List<String> cells = new ArrayList<>();
                    for (Cell cell : row) {
                        cells.add(formatter.formatCellValue(cell));
                    }
                    int last = cells.size() - 1;
                    while (last >= 0 && cells.get(last).isBlank()) {
                        last--;
                    }
                    if (last < 0) {
                        continue;
                    }
                    text.append(String.join(" | ", cells.subList(0, last + 1)).strip()).append('\n');
                    if (text.length() > MAX_DOCUMENT_CHARS * 2) {
                        break outer;
                    }
                }
            }
            return text.toString();
        }
    }

    /** CSV 优先按 UTF-8 解析，兼容 Excel 导出的 GBK 编码 */
    private static String decodeText(byte[] data) throws CharacterCodingException {
        try {
            String text = StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(data))
                    .toString();
            return text.startsWith("\uFEFF") ? text.substring(1) : text;
        } catch (CharacterCodingException exception) {
            return new String(data, Charset.forName("GBK"));
        }
    }

    private static String normalizeAndTruncate(String raw) {
        String text = raw.replace("\r\n", "\n")
                .replace('\r', '\n')
                .replaceAll("\n{3,}", "\n\n")
                .strip();
        if (text.codePointCount(0, text.length()) <= MAX_DOCUMENT_CHARS) {
            return text;
        }
        int end = text.offsetByCodePoints(0, MAX_DOCUMENT_CHARS);
        return text.substring(0, end) + "\n\n[文档内容过长，已截取前 " + MAX_DOCUMENT_CHARS + " 个字符]";
    }

    private static String resolveDocumentType(String contentType, String extension) {
        String byExtension = DOCUMENT_TYPE_BY_EXTENSION.get(extension);
        if (byExtension != null) {
            return byExtension;
        }
        return DOCUMENT_EXTENSION_BY_TYPE.containsKey(contentType) ? contentType : null;
    }

    private static String normalizeContentType(String contentType) {
        return contentType == null ? "" : contentType.toLowerCase(Locale.ROOT).split(";")[0].trim();
    }

    private static String extensionOf(String originalName) {
        if (originalName == null) {
            return "";
        }
        String name = Paths.get(originalName).getFileName().toString();
        int dot = name.lastIndexOf('.');
        return dot < 0 ? "" : name.substring(dot + 1).toLowerCase(Locale.ROOT);
    }

    private static String kindOf(StoredMeta meta) {
        return meta.kind() == null ? MessageAttachment.KIND_IMAGE : meta.kind();
    }

    private static String url(String id) {
        return "/api/uploads/" + id;
    }

    private Optional<StoredMeta> readMeta(String id) {
        if (!isUuid(id)) {
            return Optional.empty();
        }
        Path path = root.resolve(id + ".json");
        if (!Files.isRegularFile(path)) {
            return Optional.empty();
        }
        try {
            return Optional.of(MAPPER.readValue(path.toFile(), StoredMeta.class));
        } catch (IOException exception) {
            return Optional.empty();
        }
    }

    private static boolean isUuid(String id) {
        if (id == null || id.isBlank()) {
            return false;
        }
        try {
            UUID.fromString(id);
            return true;
        } catch (IllegalArgumentException exception) {
            return false;
        }
    }

    private static String sanitizeName(String original, String fallback) {
        if (original == null || original.isBlank()) {
            return fallback;
        }
        String name = Paths.get(original).getFileName().toString().trim();
        if (name.isEmpty()) {
            return fallback;
        }
        return name.length() > 120 ? name.substring(name.length() - 120) : name;
    }

    private record StoredMeta(String storedName, String fileName, String contentType, long size,
            String kind, String textName) {
    }

    public record StoredFile(byte[] data, String contentType, String fileName, String kind) {
    }
}
