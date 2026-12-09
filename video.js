/** Resolve a song's linked MV through QQ Music's returned identifiers and MP4 URLs. */
export function createVideo({ rpc, keepAlive, fail }) {
  return async function video({ id, quality = 'auto' }) {
    if (typeof id !== 'string' || !/^[a-zA-Z0-9]+$/.test(id)) fail('unavailable', '当前歌曲没有可播放的 MV');
    await keepAlive();
    const detail = await rpc('music.pf_song_detail_svr', 'get_song_detail_yqq', { song_type: 0, song_mid: id, song_id: '0' });
    const track = detail.track_info;
    if (!track || (track.mid || track.songmid) !== id) fail('unavailable', 'Song details are unavailable');
    const vid = track.mv?.vid;
    if (typeof vid !== 'string' || !/^[a-zA-Z0-9]+$/.test(vid)) fail('unavailable', '当前歌曲没有可播放的 MV');
    // Public web MV RPC, verified with a song detail response. No guessed VID or URL.
    const data = await rpc('gosrf.Stream.MvUrlProxy', 'GetMvUrls', { vids: [vid], request_typet: 10001 });
    const playableURL = value => {
      if (typeof value !== 'string' || /[\x00-\x20\x7f\\]/.test(value) || !/^https?:\/\/(?:mv|mv6)\.music\.tc\.qq\.com\//.test(value)) return false;
      try {
        const url = new URL(value);
        return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password &&
          ['mv.music.tc.qq.com', 'mv6.music.tc.qq.com'].includes(url.hostname);
      } catch { return false; }
    };
    // Only successful H.264 MP4 variants are usable on all three native players.
    const variants = (data[vid]?.mp4 || []).filter(item => item.code === 0 && item.format === 264)
      .map(item => ({ ...item, urls: [...new Set([...(item.freeflow_url || []), ...(item.url || []), ...(item.comm_url || [])]
        .filter(playableURL).map(url => url.replace(/^http:/, 'https:')))] }))
      .filter(item => item.urls.length).sort((a, b) => a.filetype - b.filetype);
    const chosen = quality === 'standard' ? variants[0] : variants.at(-1);
    if (!chosen) fail('unavailable', 'QQ Music did not provide a playable MV');
    const [url, ...backupUrls] = chosen.urls;
    return { url, backupUrls, type: 'mp4', headers: { Referer: 'https://y.qq.com/', 'User-Agent': 'Mozilla/5.0' } };
  };
}
