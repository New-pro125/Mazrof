export function capitalizeFirstLetter(str: string) {
  if (!str) return "";
  return str.charAt(0).toUpperCase() + str.slice(1).toLowerCase();
}
export function formatFileSize(size: number | undefined) {
  if (size) {
    if (size < 1024) return size + " Bytes";
    else if (size < 1024 * 1024) return Math.round(size / 1024) + " KB";
    else return Math.round(size / (1024 * 1024)) + " MB";
  } else return "";
}
export function isAllowedFileSize(size: number, userMaxSize: number) {
  const maxSize = userMaxSize * 1024 * 1024; // 100 MB in bytes
  return size <= maxSize;
}
export function getFileType(fileType: string) {
  return fileType === "" || fileType === "image" || fileType === "video" ? fileType : "file";
}
export const convertToBase64 = (
  file: Blob | File,
  callback: (base64: string | null, error: string | null) => void,
) => {
  const reader = new FileReader();

  reader.onload = () => {
    const base64String = reader.result as string;
    callback(base64String, null);
  };

  reader.onerror = (error) => {
    callback(null, `Error: ${error}`);
  };

  reader.readAsDataURL(file);
};
