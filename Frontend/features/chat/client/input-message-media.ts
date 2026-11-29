import imageCompression from "browser-image-compression";

export const KnowFileType = (file: File) => {
  // eslint-disable-next-line no-console -- helper body moved verbatim from utils/inputMessage.ts
  console.log("file", file.type);
  const fileType = file.type.startsWith("image")
    ? "image"
    : file.type.startsWith("video")
      ? "video"
      : "file";
  return fileType;
};
export const compressMedia = async (file: File | null) => {
  if (file) {
    const fileType = KnowFileType(file);
    if (fileType === "image") {
      return await compressImage(file);
    } else return file;
  }
};
export const compressImage = async (file: File) => {
  const options = {
    maxSizeMB: 1,
    maxWidthOrHeight: 1920,
    useWebWorker: true,
  };
  try {
    const compressedFile = await imageCompression(file, options);
    if (compressedFile.size < file.size) {
      return compressedFile; // Use the compressed version
    } else {
      return file; // Keep the original if it's already smaller
    }
  } catch (error) {
    // eslint-disable-next-line no-console -- helper body moved verbatim from utils/inputMessage.ts
    console.log(error);
    return file;
  }
};

export const convertFileToImageVideo = (
  file: File | null,
  setFileType: (newType: string) => void,
  setUrl: (newUrl: string) => void,
  setIsOpenAlert: (newIsOpen: boolean) => void,
) => {
  if (file) {
    const fileType = KnowFileType(file);
    if (!fileType) return;
    setFileType(fileType);

    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result;
      if (typeof result === "string") {
        setUrl(result);
        setIsOpenAlert(true);
        // eslint-disable-next-line no-console -- helper body moved verbatim from utils/inputMessage.ts
        console.log("file", result);
      }
    };
    reader.readAsDataURL(file);
  }
};
