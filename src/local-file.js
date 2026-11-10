export const reportFileTypes = [{ description: 'ReportDown 原稿', accept: { 'text/plain': ['.rd', '.md', '.reportdown', '.txt'] } }];

async function readText(file) {
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer());
}

export async function readLocalFile(handle) {
  const file = await handle.getFile();
  const original = await readText(file);
  return { name: file.name, source: original.replace(/^\uFEFF/u, ''), binding: { handle, original } };
}

export async function writeLocalFile(handle, source, original) {
  const newline = original?.match(/\r\n|\r|\n/u)?.[0] ?? '\n';
  const bom = original?.startsWith('\uFEFF') ? '\uFEFF' : '';
  const contents = bom + source.replaceAll('\n', newline);
  const writable = await handle.createWritable({ mode: 'exclusive' });
  try {
    if (original !== undefined && await readText(await handle.getFile()) !== original) {
      throw new Error('ファイルが外部で変更されました。別名で保存するか、最新版を開き直してください。');
    }
    await writable.write(contents);
    await writable.close();
  } catch (error) {
    await writable.abort().catch(() => {});
    throw error;
  }
  return { handle, original: contents };
}
