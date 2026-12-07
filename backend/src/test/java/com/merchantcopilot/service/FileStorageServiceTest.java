package com.merchantcopilot.service;

import com.merchantcopilot.dto.MessageAttachment;
import com.merchantcopilot.exception.ChatRequestException;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.poi.xssf.usermodel.XSSFRow;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class FileStorageServiceTest {

    @TempDir
    Path uploadDir;

    private FileStorageService service;

    @BeforeEach
    void setUp() {
        service = new FileStorageService(uploadDir.toString());
    }

    @Test
    void storesImageWithoutTextExtraction() {
        MessageAttachment attachment = service.store(file("shop.png", "image/png",
                "fake-image".getBytes(StandardCharsets.UTF_8)));

        assertThat(attachment.kind()).isEqualTo(MessageAttachment.KIND_IMAGE);
        assertThat(attachment.name()).isEqualTo("shop.png");
        assertThat(service.loadText(attachment.id())).isEmpty();
        assertThat(service.load(attachment.id())).hasValueSatisfying(file ->
                assertThat(file.contentType()).isEqualTo("image/png"));
    }

    @Test
    void extractsUtf8CsvText() {
        byte[] csv = "商品,成交额\n拿铁,12800\n蛋挞,3600".getBytes(StandardCharsets.UTF_8);

        MessageAttachment attachment = service.store(file("sales.csv", "text/csv", csv));

        assertThat(attachment.kind()).isEqualTo(MessageAttachment.KIND_DOCUMENT);
        assertThat(service.loadText(attachment.id())).hasValueSatisfying(text -> {
            assertThat(text).contains("商品,成交额");
            assertThat(text).contains("拿铁,12800");
        });
    }

    @Test
    void extractsDocxText() throws Exception {
        byte[] docx;
        try (XWPFDocument document = new XWPFDocument();
                ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            document.createParagraph().createRun().setText("季度经营复盘：转化率下降");
            document.write(output);
            docx = output.toByteArray();
        }

        MessageAttachment attachment = service.store(file("review.docx",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document", docx));

        assertThat(service.loadText(attachment.id()))
                .hasValueSatisfying(text -> assertThat(text).contains("季度经营复盘"));
    }

    @Test
    void extractsXlsxRows() throws Exception {
        byte[] xlsx;
        try (XSSFWorkbook workbook = new XSSFWorkbook();
                ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            XSSFSheet sheet = workbook.createSheet("销售");
            XSSFRow header = sheet.createRow(0);
            header.createCell(0).setCellValue("商品");
            header.createCell(1).setCellValue("成交额");
            XSSFRow row = sheet.createRow(1);
            row.createCell(0).setCellValue("拿铁");
            row.createCell(1).setCellValue(12800);
            workbook.write(output);
            xlsx = output.toByteArray();
        }

        MessageAttachment attachment = service.store(file("sales.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", xlsx));

        assertThat(service.loadText(attachment.id())).hasValueSatisfying(text -> {
            assertThat(text).contains("销售");
            assertThat(text).contains("拿铁");
            assertThat(text).contains("12800");
        });
    }

    @Test
    void extractsPdfText() throws Exception {
        byte[] pdf;
        try (PDDocument document = new PDDocument();
                ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            PDPage page = new PDPage();
            document.addPage(page);
            try (PDPageContentStream content = new PDPageContentStream(document, page)) {
                content.beginText();
                content.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 12);
                content.newLineAtOffset(50, 700);
                content.showText("Revenue report 2026");
                content.endText();
            }
            document.save(output);
            pdf = output.toByteArray();
        }

        MessageAttachment attachment = service.store(file("report.pdf", "application/pdf", pdf));

        assertThat(service.loadText(attachment.id()))
                .hasValueSatisfying(text -> assertThat(text).contains("Revenue report 2026"));
    }

    @Test
    void rejectsLegacyDocFormatWithClearMessage() {
        assertThatThrownBy(() -> service.store(file("legacy.doc", "application/msword",
                "not-a-real-doc".getBytes(StandardCharsets.UTF_8))))
                .isInstanceOf(ChatRequestException.class)
                .hasMessageContaining(".docx");
    }

    @Test
    void rejectsDocumentWithoutExtractableText() {
        assertThatThrownBy(() -> service.store(file("empty.csv", "text/csv",
                "   \n\n".getBytes(StandardCharsets.UTF_8))))
                .isInstanceOf(ChatRequestException.class)
                .hasMessageContaining("未能从文件中解析出文本内容");
    }

    private static MockMultipartFile file(String name, String contentType, byte[] content) {
        return new MockMultipartFile("file", name, contentType, content);
    }
}
