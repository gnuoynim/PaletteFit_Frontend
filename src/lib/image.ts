/** 업로드 이미지를 긴 변 maxSize 이하의 JPEG data URL로 줄인다. 읽을 수 없는 형식이면 reject. */
export function resizeImage(file: File, maxSize = 800, quality = 0.8): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) {
      reject(new Error("이미지 파일이 아니에요."));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("사진을 읽지 못했어요."));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error("이 사진 형식은 열 수 없어요. JPG·PNG로 다시 올려주세요."));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

/** 옷장 보관용 작은 썸네일 — localStorage 용량(약 5MB)을 아끼기 위해. */
export function makeThumbnail(dataUrl: string, maxSize = 320): Promise<string> {
  return new Promise((resolve) => {
    if (!dataUrl) return resolve("");
    const img = new window.Image();
    img.onerror = () => resolve("");
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", 0.7));
    };
    img.src = dataUrl;
  });
}
