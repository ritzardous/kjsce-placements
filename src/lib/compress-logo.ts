export async function compressLogo(file: File) {
  if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 2_000_000) {
    throw new Error('Choose a PNG, JPEG or WebP image under 2 MB.');
  }
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser cannot resize the logo.');
    for (const size of [128,96,64,48]) {
      const scale = Math.min(1, size / Math.max(bitmap.width,bitmap.height));
      canvas.width = Math.max(1,Math.round(bitmap.width*scale));
      canvas.height = Math.max(1,Math.round(bitmap.height*scale));
      context.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const result = canvas.toDataURL('image/webp',0.75);
      if (result.startsWith('data:image/webp;base64,') && result.length <= 10947) return result;
    }
    throw new Error('The image could not be saved as a small WebP. Try a simpler image or a different browser.');
  } finally { bitmap.close(); }
}
