export async function uploadCloudinaryImage(file: File, maxSizeBytes = 10 * 1024 * 1024): Promise<string> {
  const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;
  if (!cloudName || !uploadPreset || cloudName.startsWith("your_") || uploadPreset.startsWith("your_")) {
    throw new Error("Konfigurasi Cloudinary belum lengkap. Isi cloud name dan unsigned upload preset di .env.local.");
  }
  if (!file.type.startsWith("image/")) {
    throw new Error("File harus berupa gambar.");
  }
  if (file.size > maxSizeBytes) {
    throw new Error(`Ukuran gambar maksimal ${Math.floor(maxSizeBytes / (1024 * 1024))} MB.`);
  }

  const formData = new FormData();
  formData.append("file", file);
  formData.append("upload_preset", uploadPreset);

  const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, {
    method: "POST",
    body: formData
  });
  const result = await response.json() as { secure_url?: unknown; error?: { message?: unknown } };
  if (!response.ok || typeof result.secure_url !== "string") {
    const message = typeof result.error?.message === "string" ? result.error.message : `Cloudinary mengembalikan HTTP ${response.status}.`;
    throw new Error(message);
  }
  return result.secure_url;
}
