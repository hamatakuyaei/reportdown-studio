const origin = 'https://api.github.com';
const maxSourceBytes = 1024 * 1024;
const gitHash = /^[0-9a-f]{40}$/u;

function reportLocation(repository, path) {
  const parts = repository.trim().split('/');
  if (parts.length !== 2 || !/^[a-z\d][a-z\d-]*$/iu.test(parts[0]) || !/^(?!\.{1,2}$)[a-z\d_.-]+$/iu.test(parts[1])) {
    throw new Error('リポジトリを所有者/リポジトリ名の形式で入力してください。');
  }
  const filename = path.trim();
  const segments = filename.split('/');
  if (!/\.(rd|reportdown|md)$/iu.test(filename) || /[\\\x00-\x1f\x7f]/u.test(filename) || segments.some((segment) => !segment || segment === '.' || segment === '..')) {
    throw new Error('リポジトリ内の原稿パスを入力してください。例 reports/実験レポート.rd');
  }
  return {
    repository: parts.join('/').toLowerCase(),
    path: filename,
    api: `/repos/${parts.join('/')}`,
    file: segments.map(encodeURIComponent).join('/'),
  };
}

function sameGitHubFile(left, right) {
  return left?.repository === right.repository && left.path === right.path && left.branch === right.branch;
}

export async function connectGitHub(repository, path, token) {
  const location = reportLocation(repository, path);
  if (!/^github_pat_[a-z\d_]+$/iu.test(token)) throw new Error('GitHub の Fine-grained personal access token を入力してください。');

  async function request(endpoint, { body, allowMissing = false } = {}) {
    let response;
    try {
      response = await fetch(origin + endpoint, {
        method: body ? 'PUT' : 'GET',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2026-03-10',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      throw new Error('GitHub に接続できませんでした。通信状況を確認してください。');
    }
    if (response.status === 404 && allowMissing) return null;
    if (!response.ok) {
      const errors = {
        401: 'GitHub のトークンが無効か、期限切れです。',
        403: 'GitHub が操作を拒否しました。トークンの対象リポジトリと Contents の権限を確認してください。',
        404: 'GitHub に対象が見つかりません。リポジトリ、ファイルパス、トークンの対象を確認してください。',
        409: 'GitHub 上の原稿が変更された可能性があります。今の原稿を手元に保存してから、GitHub の最新版を開いてください。',
        422: 'GitHub が保存を受け付けませんでした。原稿の更新状況とブランチの書き込み設定を確認してください。',
      };
      const error = new Error(errors[response.status] ?? `GitHub で処理に失敗しました（HTTP ${response.status}）。`);
      error.status = response.status;
      throw error;
    }
    return response.json();
  }

  const metadata = await request(location.api);
  if (metadata.visibility !== 'private') throw new Error('原稿の保存先には非公開のリポジトリを指定してください。');
  if (!metadata.default_branch) throw new Error('GitHub リポジトリに既定ブランチを作成してください。');
  const fileEndpoint = `${location.api}/contents/${location.file}`;
  const target = { repository: location.repository, branch: metadata.default_branch, path: location.path };
  const fileOnBranch = `${fileEndpoint}?${new URLSearchParams({ ref: target.branch })}`;

  return {
    async open() {
      const file = await request(fileOnBranch);
      if (file.type !== 'file' || file.encoding !== 'base64' || file.size > maxSourceBytes || !gitHash.test(file.sha)) {
        throw new Error('UTF-8 の原稿ファイル（1 MiB 以内）を指定してください。');
      }
      let source;
      try {
        const bytes = Uint8Array.from(atob(file.content), (char) => char.charCodeAt(0));
        source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      } catch {
        throw new Error('原稿を UTF-8 として読み込めませんでした。');
      }
      return { source, binding: { ...target, sha: file.sha } };
    },
    async save(source, binding) {
      const bytes = new TextEncoder().encode(source);
      if (bytes.length > maxSourceBytes) throw new Error('GitHub に保存できる原稿は 1 MiB までです。');
      const sha = sameGitHubFile(binding, target) && gitHash.test(binding.sha) ? binding.sha : undefined;
      if (!sha && await request(fileOnBranch, { allowMissing: true })) {
        throw new Error('同じパスに原稿があります。既存の原稿を更新する場合は、先に GitHub から開いてください。');
      }
      let binary = '';
      for (let offset = 0; offset < bytes.length; offset += 8192) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
      }
      const result = await request(fileEndpoint, { body: {
        message: `Update ${location.path}`,
        branch: target.branch,
        content: btoa(binary),
        sha,
      } });
      const url = gitHash.test(result.commit?.sha) ? `https://github.com/${target.repository}/commit/${result.commit.sha}` : null;
      return { binding: { ...target, sha: result.content?.sha }, url };
    },
  };
}
