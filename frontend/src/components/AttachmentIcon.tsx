import {
  FileExcelOutlined,
  FilePdfOutlined,
  FileTextOutlined,
  FileWordOutlined,
} from '@ant-design/icons';

export function AttachmentIcon({ name }: { name: string }) {
  const extension = name.split('.').pop()?.toLowerCase();
  if (extension === 'pdf') return <FilePdfOutlined />;
  if (extension === 'xlsx' || extension === 'xls' || extension === 'csv') {
    return <FileExcelOutlined />;
  }
  if (extension === 'docx' || extension === 'doc') return <FileWordOutlined />;
  return <FileTextOutlined />;
}
