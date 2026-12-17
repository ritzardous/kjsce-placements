export function validAnnouncementLogo(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 11000 || !/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) return false;
  const image = Buffer.from(value.slice('data:image/webp;base64,'.length), 'base64');
  if (image.length < 30 || image.length > 8192 || image.toString('ascii',0,4) !== 'RIFF' ||
    image.readUInt32LE(4) !== image.length-8 || image.toString('ascii',8,12) !== 'WEBP') return false;
  const format=image.toString('ascii',12,16);
  if (format==='VP8 ' && image.readUIntLE(23,3)===0x2a019d) {
    return (image.readUInt16LE(26)&0x3fff)<=128 && (image.readUInt16LE(28)&0x3fff)<=128;
  }
  if (format==='VP8L' && image[20]===0x2f) {
    const dimensions=image.readUInt32LE(21);
    return (dimensions&0x3fff)<128 && ((dimensions>>>14)&0x3fff)<128;
  }
  if (format==='VP8X' && !(image[20]&2)) return image.readUIntLE(24,3)<128 && image.readUIntLE(27,3)<128;
  return false;
}
