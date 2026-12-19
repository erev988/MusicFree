/**
 * 下载完成后补内嵌封面：下载那一刻条目还没带封面（如搜索结果没拉详情）、
 * 或原生按封面地址拉取失败时，文件里就没有封面；第三方播放器只看文件自带的，
 * 而 MusicFree 还能按插件 / 网络补出来。
 *
 * 这里在完成后补一次：文件已有封面不动；没有就先取条目自带地址，没有就问插件 getMusicInfo；
 * 拉到图片写进标签。失败不影响下载本身
 */
import {
    CachesDirectoryPath,
    downloadFile,
    unlink,
} from '@dr.pogodin/react-native-fs';

import { readTags, writeTags } from '@/infra/audioTags';

import type { IPluginManager } from '@/core/plugin';
import type { DeepReadonly, MusicItem } from '@/types';

/** 封面图上限（与原生下载侧一致，拉取超限当失败） */
const COVER_MAX_BYTES = 2 * 1024 * 1024;

export interface EmbedCoverInput {
    item: DeepReadonly<MusicItem>;
    path: string;
    plugins: IPluginManager;
}

/** 封面地址：条目自带优先，没有就问插件 getMusicInfo（和播放页补封面同一条来源） */
async function resolveArtwork(
    item: DeepReadonly<MusicItem>,
    plugins: IPluginManager,
): Promise<string | undefined> {
    const own = typeof item.artwork === 'string' ? item.artwork.trim() : '';
    if (own) {
        return own;
    }
    try {
        const plugin = plugins.getByMediaItem(item as MusicItem);
        if (!plugin?.supportedMethods.has('getMusicInfo')) {
            return undefined;
        }
        const patch = await plugin.methods.getMusicInfo(item as MusicItem);
        const artwork =
            typeof patch?.artwork === 'string' ? patch.artwork.trim() : '';
        return artwork || undefined;
    } catch {
        return undefined;
    }
}

/** 给下载完成的文件补内嵌封面；文件已有封面、拿不到地址或拉取失败都静默跳过 */
export async function embedDownloadedCover(
    input: EmbedCoverInput,
): Promise<void> {
    const { item, path, plugins } = input;
    try {
        const snapshot = await readTags(path);
        if (snapshot.hasCoverArt) {
            return; // 原生已写入或源文件自带封面，不动
        }
    } catch {
        return; // 读不出标签（格式不支持等），不必再试
    }
    const artwork = await resolveArtwork(item, plugins);
    if (!artwork) {
        return;
    }
    const tmp = `${CachesDirectoryPath}/dl-cover-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2)}.tmp`;
    try {
        const res = await downloadFile({
            fromUrl: artwork,
            toFile: tmp,
            connectionTimeout: 15000,
            readTimeout: 15000,
        }).promise;
        if (
            res.statusCode < 200 ||
            res.statusCode >= 300 ||
            res.bytesWritten <= 0 ||
            res.bytesWritten > COVER_MAX_BYTES
        ) {
            return;
        }
        await writeTags(path, { cover: { op: 'replace', imagePath: tmp } });
    } catch {
        // best-effort：下载本身已完成，封面补不上就保持现状
    } finally {
        await unlink(tmp).catch(() => undefined);
    }
}
