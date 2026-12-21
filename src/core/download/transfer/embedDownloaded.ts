/**
 * 下载完成后的文件补全：歌词（内嵌 / 同名 .lrc）与封面
 *
 * 钩子与批量补写收在这里，Download 只负责注入依赖；歌词开关每次现读
 */
import { embedDownloadedCover } from './embedCover';
import { embedDownloadedLyric } from './embedLyric';

import type { DownloadedEntry } from '../downloaded/types';
import type { IConfig } from '@/core/config';
import type { ILyric, LyricText } from '@/core/lyric';
import type { IPluginManager } from '@/core/plugin';
import type { DeepReadonly, MusicItem } from '@/types';

export interface EmbedDeps {
    readonly config: IConfig;
    readonly lyric: ILyric;
    readonly bilingualLrc: (text: LyricText) => string;
    readonly plugins: IPluginManager;
}

type EmbedHook = (
    item: DeepReadonly<MusicItem>,
    path: string,
) => Promise<void>;

/** 完成入账后写歌词的钩子：配置现读，两个歌词开关都关时直接跳过 */
export function createLyricEmbedHook(deps: EmbedDeps): EmbedHook {
    return (item, path) => {
        const embed = deps.config.get('lyric.embedOnDownload') ?? true;
        const saveLrc = deps.config.get('lyric.saveLrcOnDownload') ?? false;
        if (!embed && !saveLrc) {
            return Promise.resolve();
        }
        return embedDownloadedLyric({
            lyric: deps.lyric,
            item,
            path,
            embed,
            saveLrc,
            translation:
                deps.config.get('lyric.writeTranslationOnDownload') ?? true,
            bilingualLrc: deps.bilingualLrc,
        });
    };
}

/** 完成入账后补封面的钩子：条目当时没带封面或原生拉取失败时问插件补一次 */
export function createCoverEmbedHook(deps: EmbedDeps): EmbedHook {
    return (item, path) =>
        embedDownloadedCover({ item, path, plugins: deps.plugins });
}

/** 批量给已下载文件补歌词与封面；逐首隔离失败，返回处理过的首数 */
export async function backfillDownloadedEmbed(
    deps: EmbedDeps,
    entries: readonly DownloadedEntry[],
    onProgress?: (done: number, total: number) => void,
    overwrite = false,
): Promise<number> {
    const embed = deps.config.get('lyric.embedOnDownload') ?? true;
    const saveLrc = deps.config.get('lyric.saveLrcOnDownload') ?? false;
    const translation =
        deps.config.get('lyric.writeTranslationOnDownload') ?? true;
    const withLyric = embed || saveLrc;
    let done = 0;
    for (const entry of entries) {
        if (withLyric) {
            try {
                await embedDownloadedLyric({
                    lyric: deps.lyric,
                    item: entry.item,
                    path: entry.file.path,
                    embed,
                    saveLrc,
                    translation,
                    bilingualLrc: deps.bilingualLrc,
                    overwrite,
                });
            } catch {
                // 单首取词失败不挡后面的
            }
        }
        try {
            await embedDownloadedCover({
                item: entry.item,
                path: entry.file.path,
                plugins: deps.plugins,
            });
        } catch {
            // 单首封面失败不挡后面的
        }
        done += 1;
        onProgress?.(done, entries.length);
    }
    return entries.length;
}
