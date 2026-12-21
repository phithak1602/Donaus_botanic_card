export interface Picked {
  file: File;
  url: string;
  width: number;
  height: number;
}

export const MAX_BYTES = 5 * 1024 * 1024;

const size = (url: string) =>
  new Promise<{ width: number; height: number }>((done) => {
    const img = new Image();
    img.onload = () => done({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => done({ width: 0, height: 0 });
    img.src = url;
  });

export async function readPicture(file: File): Promise<Picked> {
  const url = URL.createObjectURL(file);
  return { file, url, ...(await size(url)) };
}

export function pictureProblem({ file, width, height }: Picked, portrait: boolean): string | null {
  if (file.type !== 'image/png' && file.type !== 'image/jpeg') return 'ใช้ได้เฉพาะไฟล์ PNG หรือ JPG';
  if (file.size > MAX_BYTES) return 'ไฟล์ใหญ่เกิน 5 MB ย่อรูปแล้วเลือกใหม่';
  if (!width || !height) return 'เปิดไฟล์นี้ไม่ได้ ลองเลือกไฟล์อื่น';
  if (portrait && width >= height) return 'รูปนี้เป็นแนวนอน ต้องใช้รูปแนวตั้ง';
  return null;
}
