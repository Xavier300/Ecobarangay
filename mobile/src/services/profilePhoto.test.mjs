import assert from "node:assert/strict";
import { test } from "node:test";
import { registerHooks } from "node:module";

const state = (globalThis.profilePhotoTest = {
  calls: [],
  size: 100,
  updateError: null,
  uploadError: null,
  row: true,
});
registerHooks({
  resolve(specifier, context, next) {
    if (
      specifier === "expo-crypto" ||
      specifier === "expo-file-system" ||
      specifier === "expo-linking" ||
      specifier.endsWith("/supabase/client")
    )
      return { url: `test:${specifier}`, shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    const shared = "const s=globalThis.profilePhotoTest;";
    let source;
    if (url === "test:expo-crypto") source = "export function randomUUID(){return 'new-photo'}";
    if (url === "test:expo-file-system")
      source =
        shared +
        "export class File {constructor(){this.size=s.size;this.type='image/jpeg'} async arrayBuffer(){return new ArrayBuffer(1)}}";
    if (url === "test:expo-linking")
      source = "export function createURL(path){return 'ecobarangay://'+path}";
    if (url.endsWith("/supabase/client"))
      source =
        shared +
        `export const supabase={
      from(table){return {update(value){s.calls.push(['update',table,value]);return this},eq(key,value){s.calls.push(['scope',key,value]);return this},select(){return this},async maybeSingle(){return {data:s.row?{id:'owner'}:null,error:s.updateError}}}},
      auth:{async resetPasswordForEmail(email,options){s.calls.push(['reset',email,options]);return {error:null}}},
      storage:{from(bucket){return {
        async upload(path,body,options){s.calls.push(['upload',bucket,path,body instanceof ArrayBuffer,options]);return {error:s.uploadError}},
        async remove(paths){s.calls.push(['remove',bucket,paths]);return {error:null}},
        async createSignedUrl(path,seconds){s.calls.push(['sign',bucket,path,seconds]);return {data:{signedUrl:'signed-photo'},error:null}}
      }}}
    };`;
    return source ? { format: "module", source, shortCircuit: true } : next(url, context);
  },
});
const { saveProfilePhoto, removeProfilePhoto, profilePhotoUrl } = await import("./profilePhoto.ts");
const { requestPasswordReset } = await import("../auth/passwordRecovery.ts");
const asset = { uri: "file:///picture.jpg", mimeType: "image/jpeg" };
function reset() {
  state.calls = [];
  state.size = 100;
  state.updateError = null;
  state.uploadError = null;
  state.row = true;
}

test("photo upload uses own path, binary data and updates profile before deleting old photo", async () => {
  reset();
  await saveProfilePhoto("owner", asset, "owner/old.jpg");
  assert.deepEqual(
    state.calls.map((call) => call[0]),
    ["upload", "update", "scope", "remove"],
  );
  assert.deepEqual(state.calls[0], [
    "upload",
    "profile-photos",
    "owner/new-photo.jpg",
    true,
    { contentType: "image/jpeg", upsert: false },
  ]);
  assert.deepEqual(state.calls[1], ["update", "profiles", { avatar_url: "owner/new-photo.jpg" }]);
  assert.deepEqual(state.calls[2], ["scope", "id", "owner"]);
});
test("failed profile update rolls back only new upload, preserving old picture", async () => {
  reset();
  state.updateError = new Error("Save failed");
  await assert.rejects(saveProfilePhoto("owner", asset, "owner/old.jpg"), /Save failed/);
  assert.deepEqual(state.calls.at(-1), ["remove", "profile-photos", ["owner/new-photo.jpg"]]);
  reset();
  state.row = false;
  await assert.rejects(saveProfilePhoto("owner", asset, "owner/old.jpg"), /Could not save/);
});
test("invalid files and failed uploads never update profile", async () => {
  reset();
  state.size = 6 * 1024 * 1024;
  await assert.rejects(saveProfilePhoto("owner", asset, null), /5 MB/);
  assert.equal(state.calls.length, 0);
  reset();
  await assert.rejects(saveProfilePhoto("owner", { ...asset, mimeType: "image/gif" }, null), /JPG/);
  assert.equal(state.calls.length, 0);
  reset();
  state.uploadError = new Error("Upload failed");
  await assert.rejects(saveProfilePhoto("owner", asset, null), /Upload failed/);
  assert.equal(state.calls.length, 1);
});
test("remove clears own profile first and never deletes another account's path", async () => {
  reset();
  await removeProfilePhoto("owner", "other/photo.jpg");
  assert.deepEqual(
    state.calls.map((call) => call[0]),
    ["update", "scope"],
  );
  assert.deepEqual(state.calls[0][2], { avatar_url: null });
  reset();
  await removeProfilePhoto("owner", "owner/photo.jpg");
  assert.equal(state.calls.at(-1)[0], "remove");
  reset();
  state.updateError = new Error("Save failed");
  await assert.rejects(removeProfilePhoto("owner", "owner/photo.jpg"), /Save failed/);
  assert.equal(
    state.calls.some((call) => call[0] === "remove"),
    false,
  );
});
test("private photo URLs expire and reset reuses account-email recovery redirect", async () => {
  reset();
  assert.equal(await profilePhotoUrl("owner/photo.jpg"), "signed-photo");
  assert.deepEqual(state.calls[0], ["sign", "profile-photos", "owner/photo.jpg", 3600]);
  await requestPasswordReset("resident@example.test");
  assert.deepEqual(state.calls[1], [
    "reset",
    "resident@example.test",
    { redirectTo: "ecobarangay:///reset-password" },
  ]);
});
