import { describe, expect, test } from "bun:test";

import { allowedFile, canUploadVault, formatSize, leftToUpload, mayRemove, mergeFiles, parseFiles, vaultPath, vaultRow } from "./vault";

const uid = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const row = (over: object = {}) => ({
  id: "a", file_name: "title.pdf", file_path: `${uid}/x-title.pdf`, file_type: "application/pdf", file_size: 2048, title: "Land title — title.pdf",
  created_at: "2026-12-01T00:00:00Z", uploaded_by: uid, user_id: uid, team_upload: false, ...over,
});

describe("the file vault", () => {
  test("a person removes only what they put into their own vault themselves", () => {
    const [mine] = parseFiles([row()]);
    expect(mayRemove(mine, uid)).toBe(true);
    expect(mayRemove(parseFiles([row({ team_upload: true, uploaded_by: other, file_path: `${uid}/${other}/x.pdf` })])[0], uid)).toBe(false);
    expect(mayRemove(parseFiles([row({ shared_with_me: true, uploaded_by: other, file_path: `${other}/x.pdf` })])[0], uid)).toBe(false);
    expect(mayRemove(mine, other)).toBe(false);
  });

  test("own and shared documents are listed newest first, each once", () => {
    const own = parseFiles([row({ id: "a", created_at: "2026-12-01T00:00:00Z" }), row({ id: "b", created_at: "2026-12-10T00:00:00Z" })]);
    const received = parseFiles([row({ id: "b", shared_with_me: true }), row({ id: "c", shared_with_me: true, uploader_email: "Ana Cruz", created_at: "2026-12-05T00:00:00Z" })]);
    const all = mergeFiles(own, received);
    expect(all.map((f) => f.id)).toEqual(["b", "c", "a"]);
    expect(all[1].sharedBy).toBe("Ana Cruz");
  });

  test("documents, sheets, pictures and text files are taken; anything else is not", () => {
    for (const name of ["a.pdf", "a.DOCX", "scan.jpeg", "list.csv"]) expect(allowedFile(name)).toBe(true);
    for (const name of ["app.apk", "run.exe", "noending", ".pdf"]) expect(allowedFile(name)).toBe(false);
  });

  test("a document is stored under the person's own folder with a safe name", () => {
    expect(vaultPath(uid, "u1", "Titulo ng lupa (1).pdf")).toBe(`${uid}/u1-Titulo_ng_lupa__1_.pdf`);
  });

  test("an upload is recorded with the kind of document and the person's confirmation", () => {
    expect(vaultRow({ uid, path: `${uid}/u1-a.pdf`, name: "a.pdf", size: 10, type: "", category: "Land title", locale: "fil" })).toEqual({
      user_id: uid, uploaded_by: uid, team_upload: false, file_name: "a.pdf", file_path: `${uid}/u1-a.pdf`, file_size: 10, file_type: "application/octet-stream",
      title: "Land title — a.pdf", description: "Land title", permission_confirmed: true, permission_confirmation_version: "vault-upload-consent-v1", permission_confirmation_language: "fil",
    });
  });

  test("nothing is uploaded before the owner's permission is confirmed", () => {
    expect(canUploadVault(false, 2, false)).toBe(false);
    expect(canUploadVault(true, 0, false)).toBe(false);
    expect(canUploadVault(true, 1, true)).toBe(false);
    expect(canUploadVault(true, 1, false)).toBe(true);
  });

  test("sizes are shown the way people read them", () => {
    expect(formatSize(900)).toBe("900 B");
    expect(formatSize(2048)).toBe("2 KB");
    expect(formatSize(5 * 1024 * 1024)).toBe("5.0 MB");
    expect(formatSize(null)).toBe("");
  });
});

describe("trying an upload again", () => {
  test("a document that already arrived is not sent a second time", () => {
    const files = [{ uri: "a" }, { uri: "b" }, { uri: "c" }];
    expect(leftToUpload(files, [])).toEqual(files);
    expect(leftToUpload(files, ["a"])).toEqual([{ uri: "b" }, { uri: "c" }]);
    expect(leftToUpload(files, ["a", "b", "c"])).toEqual([]);
  });
});
