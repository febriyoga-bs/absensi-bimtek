// Keep dimensions and the burned-in watermark; reduce JPEG quality before
// transport. A target is not a measured guarantee for all camera images.
export function compressedJpeg(canvas,targetBytes=150000) {
  let image;
  for (const quality of [0.75,0.65,0.55,0.45]) {
    image=canvas.toDataURL('image/jpeg',quality);
    if (Math.floor((image.length-image.indexOf(',')-1)*3/4)<=targetBytes) break;
  }
  return image;
}
