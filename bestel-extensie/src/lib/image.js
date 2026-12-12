// Verkleint een telefoonfoto zodat hij snel en binnen de limieten van de API past.
const MAX_SIDE = 2400;
const MAX_BYTES = 4.5 * 1024 * 1024; // de API accepteert max. 5 MB per afbeelding

export function scaledSize(width, height, maxSide = MAX_SIDE) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function prepareImage(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(
      `"${file.name || "Afbeelding"}" kan niet geopend worden. Is het een HEIC-foto van een iPhone? ` +
        "Zet de iPhone-camera dan op 'Meest compatibel' (Instellingen > Camera > Formaten) of stuur de foto als JPG.",
    );
  }
  let side = MAX_SIDE;
  for (let attempt = 0; attempt < 4; attempt++) {
    const { width, height } = scaledSize(bitmap.width, bitmap.height, side);
    const canvas = new OffscreenCanvas(width, height);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, width, height);
    const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.88 });
    if (blob.size * 1.37 < MAX_BYTES) {
      bitmap.close();
      return { mediaType: "image/jpeg", data: await blobToBase64(blob), previewUrl: URL.createObjectURL(blob) };
    }
    side = Math.round(side * 0.75);
  }
  bitmap.close();
  throw new Error("De foto is te groot. Probeer een kleinere foto.");
}
