import { randomUUID } from "expo-crypto";
import { File } from "expo-file-system";
import type { ImagePickerAsset } from "expo-image-picker";
import { supabase } from "../supabase/client";

const bucket = "profile-photos";

function ownedPath(userId: string, path: string | null): path is string {
  return !!path && path.startsWith(`${userId}/`) && !path.includes("..") && !path.includes(":");
}

async function updatePhotoPath(userId: string, path: string | null) {
  const { data, error } = await supabase
    .from("profiles")
    .update({ avatar_url: path })
    .eq("id", userId)
    .select("id")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Could not save your profile picture. Please sign in again.");
}

export async function saveProfilePhoto(
  userId: string,
  asset: ImagePickerAsset,
  previousPath: string | null,
) {
  const file = new File(asset.uri);
  const mime = asset.mimeType || file.type || "image/jpeg";
  if (!["image/jpeg", "image/png", "image/webp"].includes(mime))
    throw new Error("Choose a JPG, PNG or WebP picture.");
  if (file.size <= 0 || file.size > 5 * 1024 * 1024)
    throw new Error("Choose a picture smaller than 5 MB.");
  const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
  const path = `${userId}/${randomUUID()}.${ext}`;
  const uploaded = await supabase.storage
    .from(bucket)
    .upload(path, await file.arrayBuffer(), { contentType: mime, upsert: false });
  if (uploaded.error) throw uploaded.error;
  try {
    await updatePhotoPath(userId, path);
  } catch (error) {
    await supabase.storage
      .from(bucket)
      .remove([path])
      .catch(() => undefined);
    throw error;
  }
  // Keep the old photo until the new path is saved; cleanup never invalidates a successful save.
  if (ownedPath(userId, previousPath))
    await supabase.storage
      .from(bucket)
      .remove([previousPath])
      .catch(() => undefined);
}

export async function removeProfilePhoto(userId: string, previousPath: string | null) {
  await updatePhotoPath(userId, null);
  if (ownedPath(userId, previousPath))
    await supabase.storage
      .from(bucket)
      .remove([previousPath])
      .catch(() => undefined);
}

export async function profilePhotoUrl(path: string) {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 3600);
  if (error) throw error;
  return data.signedUrl;
}
