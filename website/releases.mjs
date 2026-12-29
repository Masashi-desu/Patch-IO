const repository = 'Masashi-desu/Patch-IO';
export const sourceURL = 'https://github.com/'+repository;
export const releasesURL = sourceURL+'/releases';
export const packages = {
  mac:'Patch-IO-macOS.zip',
  windows:'Patch-IO-Windows-x64.zip',
  linuxX64:'Patch-IO-Linux-x64.tar.gz',
  linuxArm64:'Patch-IO-Linux-arm64.tar.gz',
};

// Only release metadata is read, and only at build time. The public site
// sends visitors to the release notes and Assets on GitHub.
export async function latestRelease(request=fetch) {
  const headers = {Accept:'application/vnd.github+json'};
  if (process.env.GH_TOKEN) headers.Authorization = 'Bearer '+process.env.GH_TOKEN;
  const response = await request(`https://api.github.com/repos/${repository}/releases/latest`,
    {headers,signal:AbortSignal.timeout(15000),redirect:'error'});
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('GitHub Releases returned HTTP '+response.status);
  const release = await response.json();
  if (release.draft || release.prerelease) return null;
  if (!release.tag_name || typeof release.tag_name !== 'string' || !Array.isArray(release.assets))
    throw new Error('Invalid GitHub release');
  const assets = release.assets.filter(a=>a.state==='uploaded' && a.size>0 &&
    Object.values(packages).includes(a.name)).map(a=>a.name);
  return assets.length ? {tag:release.tag_name,assets} : null;
}
