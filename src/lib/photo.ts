// Fotos de perfil: se recortan cuadradas y se achican en el teléfono antes de
// subirlas (256 px, JPEG ~20 KB). Así cargan al instante y no gastan datos.
// Sirve cualquier foto de la galería, incluida la de WhatsApp guardada.

export const PHOTO_SIZE = 256

export async function squarePhoto(file: Blob, size: number = PHOTO_SIZE): Promise<Blob> {
  // respeta la orientación de la cámara (EXIF)
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const side = Math.min(bitmap.width, bitmap.height)
  const sx = (bitmap.width - side) / 2
  const sy = (bitmap.height - side) / 2
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No se pudo procesar la foto')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, size, size)
  bitmap.close()
  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo procesar la foto'))), 'image/jpeg', 0.82),
  )
}
