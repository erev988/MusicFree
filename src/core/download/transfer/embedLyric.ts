/**
 * 下载完成后把歌词落到文件：内嵌 LYRICS（标签）+ 可选同名 .lrc 旁挂
 *
 * 为什么在下载侧做：用户常在第三方播放器里听下载好的文件，那边只看文件自带的歌词，
 * 不认 MusicFree 的歌词缓存。下载这一刻插件音源正好可用，顺手取一次词写进文件最省事
 *
 * 两种写法都不覆盖已有内容：文件里已有 LYRICS（用户自己放的内嵌词）或已有同名 .lrc 时跳过，
 * 免得把用户手动修过的词冲掉。失败不影响下载入账，由调用方吞掉
 */
import { exists, writeFile } from '@dr.pogodin/react-native-fs';

import { readTags, writeTags } from '@/infra/audioTags';

import type { ILyric, LyricText } from '@/core/lyric';
import type { DeepReadonly, MusicItem } from '@/types';

/** 同名旁挂 .lrc 的路径：换最后一段扩展名，无扩展名则追加（与本地插件的读法一致） */
export function sidecarLrcPath(path: string): string {
    const dot = path.lastIndexOf('.');
    const slash = path.lastIndexOf('/');
    return dot > slash ? `${path.slice(0, dot)}.lrc` : `${path}.lrc`;
}

export interface EmbedLyricInput {
    lyric: ILyric;
    item: DeepReadonly<MusicItem>;
    path: string;
    /** 是否写内嵌 LYRICS */
    embed: boolean;
    /** 是否同时写同名 .lrc */
    saveLrc: boolean;
    /** 是否把译文并进歌词（双语 LRC，每句原文后跟同时间戳译文） */
    translation: boolean;
    /** 正文 + 译文合成双语 LRC（歌词模块注入的纯函数） */
    bilingualLrc: (text: LyricText) => string;
    /** 覆盖文件里已有的内嵌歌词与同名 .lrc（修旧下载用）；缺省只补不覆盖 */
    overwrite?: boolean;
}

/**
 * 取当前生效的歌词并落进文件；没有歌词、文件已有歌词时静默跳过
 * 译文按开关并进双语 LRC（译文行与原文共用时间戳）
 */
export async function embedDownloadedLyric(input: EmbedLyricInput): Promise<void> {
    const {
        lyric,
        item,
        path,
        embed,
        saveLrc,
        translation,
        bilingualLrc,
        overwrite,
    } = input;
    const text = await lyric.getEffectiveLyric(item as MusicItem);
    const rawLrc = (
        text.text
            ? translation
                ? bilingualLrc(text.text)
                : text.text.rawLrc
            : ''
    ).trim();
    if (!rawLrc) {
        return;
    }
    if (saveLrc) {
        try {
            const lrcPath = sidecarLrcPath(path);
            if (overwrite || !(await exists(lrcPath))) {
                await writeFile(lrcPath, rawLrc, 'utf8');
            }
        } catch {
            // 旁挂写不了不影响内嵌
        }
    }
    if (!embed) {
        return;
    }
    try {
        const snapshot = await readTags(path);
        if (!overwrite && snapshot.fields.LYRICS?.[0]?.trim()) {
            return; // 文件里已有内嵌歌词，不覆盖（覆盖模式除外）
        }
        await writeTags(path, { setFields: { LYRICS: [rawLrc] } });
    } catch {
        // 格式不支持 / 文件不可写：下载本身不受影响
    }
}
