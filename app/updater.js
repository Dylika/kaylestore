// In-app updater: compares this build's versionCode with the latest GitHub release's version.json,
// then downloads the APK and hands it to Android's installer (the user taps "Install" once).
import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system';
import * as IntentLauncher from 'expo-intent-launcher';

export const REPO = 'Dylika/kaylestore';
export const RELEASES_PAGE = `https://github.com/${REPO}/releases/latest`;
export const BUILD = Number(Constants.expoConfig?.android?.versionCode ?? 0);
export const VERSION = Constants.expoConfig?.version ?? '0';
const VERSION_URL = `https://github.com/${REPO}/releases/latest/download/version.json`;
const URL_PREFIX = `https://github.com/${REPO}/releases/download/`;

// Returns the version.json object when a newer build exists, else null.
export async function checkUpdate() {
  const res = await fetch(`${VERSION_URL}?t=${Date.now()}`, { headers: { 'Cache-Control': 'no-cache' } });
  if (!res.ok) return null;
  const j = await res.json();
  if (!(Number(j.build) > BUILD) || typeof j.url !== 'string' || !j.url.startsWith(URL_PREFIX)) return null;
  return j;
}

export async function downloadAndInstall(info, onProgress) {
  if (!info.url.startsWith(URL_PREFIX)) throw new Error('untrusted update url');
  const dest = `${FileSystem.cacheDirectory}update-${info.build}.apk`;
  const dl = FileSystem.createDownloadResumable(info.url, dest, {}, (p) => {
    if (p.totalBytesExpectedToWrite > 0) onProgress(p.totalBytesWritten / p.totalBytesExpectedToWrite);
  });
  const r = await dl.downloadAsync();
  if (!r || r.status !== 200) throw new Error(`download failed (${r ? r.status : 'no response'})`);
  const content = await FileSystem.getContentUriAsync(r.uri);
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: content, flags: 1, type: 'application/vnd.android.package-archive',
  });
}
