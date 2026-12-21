import { useState } from 'react';
import { Platform } from 'react-native';

import { showToast } from '@/components/overlay';
import { Section } from '@/components/ui/Section';
import { useConfig } from '@/core/config';
import { download } from '@/core/download';
import { floatingLyric } from '@/core/floatingLyric';
import { useT } from '@/i18n';
import { showConfirmDialog } from '@/widgets/overlays/ConfirmDialog';
import { showFloatingLyricSettingsPanel } from '@/widgets/overlays/FloatingLyricSettingsPanel';

import { ActionRow, ControlledSwitchRow, SwitchRow } from './SettingRows';

import type { ReactElement } from 'react';

/**
 * 歌词分区：自动搜索是跨平台偏好；悬浮歌词两行仅 Android 显示
 */
export function LyricSection(): ReactElement {
    const t = useT();
    return (
        <Section title={t('settings.lyric.section')}>
            <SwitchRow
                configKey="lyric.autoSearchLyric"
                label={t('settings.lyric.autoSearch')}
                description={t('settings.lyric.autoSearchHint')}
            />
            <SwitchRow
                configKey="lyric.embedOnDownload"
                label={t('settings.lyric.embedOnDownload')}
                description={t('settings.lyric.embedOnDownloadHint')}
            />
            <SwitchRow
                configKey="lyric.saveLrcOnDownload"
                label={t('settings.lyric.saveLrcOnDownload')}
                description={t('settings.lyric.saveLrcOnDownloadHint')}
            />
            <SwitchRow
                configKey="lyric.writeTranslationOnDownload"
                label={t('settings.lyric.writeTranslationOnDownload')}
                description={t('settings.lyric.writeTranslationOnDownloadHint')}
            />
            <WriteLyricRow />
            <RepairLyricRow />
            {Platform.OS === 'android' ? <AndroidFloatingLyricRows /> : null}
        </Section>
    );
}

/** 悬浮歌词开启要先过系统权限，不能用一次 config.set 的普通 SwitchRow */
function AndroidFloatingLyricRows(): ReactElement {    const t = useT();
    const enabled = useConfig('floatingLyric.enabled') ?? false;
    return (
        <>
            <ControlledSwitchRow
                label={t('settings.lyric.floatingLyric')}
                checked={enabled}
                onChange={next => {
                    if (next) {
                        // 无权限是正常分支：core 发引导事件、不落库，开关自然回弹到关
                        floatingLyric.enable().catch(e => {
                            if (__DEV__) {
                                console.warn('[settings] 开启悬浮歌词失败', e);
                            }
                        });
                    } else {
                        floatingLyric.disable();
                    }
                }}
            />
            <ActionRow
                label={t('settings.lyric.floatingLyricSettings')}
                onPress={() => showFloatingLyricSettingsPanel()}
            />
        </>
    );
}

/** 给已下载的文件补写歌词：一次性批处理，按当前两个开关决定写标签还是 .lrc */
function WriteLyricRow(): ReactElement {
    const t = useT();
    const [busy, setBusy] = useState(false);
    return (
        <ActionRow
            label={t('settings.lyric.writeToDownloaded')}
            description={t('settings.lyric.writeToDownloadedHint')}
            busy={busy}
            disabled={busy}
            onPress={() => {
                if (busy) {
                    return;
                }
                setBusy(true);
                download
                    .writeLyricsToDownloaded()
                    .then(count => {
                        showToast(
                            t('settings.lyric.writeToDownloadedDone', { count }),
                            { type: 'success' },
                        );
                    })
                    .catch(() => {
                        showToast(t('feedback.operationFailed'), {
                            type: 'error',
                        });
                    })
                    .finally(() => setBusy(false));
            }}
        />
    );
}

/** 按当前歌词源重写已下载文件的歌词：会覆盖已有内嵌歌词 / 同名 .lrc，先确认 */
function RepairLyricRow(): ReactElement {
    const t = useT();
    const [busy, setBusy] = useState(false);
    return (
        <ActionRow
            label={t('settings.lyric.repairDownloaded')}
            description={t('settings.lyric.repairDownloadedHint')}
            busy={busy}
            disabled={busy}
            onPress={() => {
                if (busy) {
                    return;
                }
                showConfirmDialog({
                    title: t('settings.lyric.repairDownloadedConfirmTitle'),
                    message: t(
                        'settings.lyric.repairDownloadedConfirmMessage',
                    ),
                    confirmText: t('settings.lyric.repairDownloaded'),
                    danger: true,
                })
                    .then(ok => {
                        if (!ok) {
                            return;
                        }
                        setBusy(true);
                        download
                            .repairDownloadedLyrics()
                            .then(count => {
                                showToast(
                                    t('settings.lyric.writeToDownloadedDone', {
                                        count,
                                    }),
                                    { type: 'success' },
                                );
                            })
                            .catch(() => {
                                showToast(t('feedback.operationFailed'), {
                                    type: 'error',
                                });
                            })
                            .finally(() => setBusy(false));
                    })
                    .catch(() => undefined);
            }}
        />
    );
}
