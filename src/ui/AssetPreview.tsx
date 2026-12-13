import type { EpubBook } from '../core/epub';
import { basename, dirname, extname, formatBytes } from '../core/paths';
import { Icon } from './icons';

interface Props {
  book: EpubBook;
  path: string;
  onDelete: (path: string) => void;
  onBack: () => void;
}

const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif', 'svg']);
const AUDIO_EXT = new Set(['mp3', 'm4a', 'ogg', 'wav', 'aac']);
const VIDEO_EXT = new Set(['mp4', 'webm', 'ogv']);

/** 二进制资源预览：图片 / 音频 / 视频，其它类型显示元信息 */
export function AssetPreview({ book, path, onDelete, onBack }: Props) {
  const ext = extname(path);
  const bytes = book.entries.get(path);
  const url = book.assetUrl(path);
  const size = bytes?.byteLength ?? 0;

  const kind = IMAGE_EXT.has(ext)
    ? 'image'
    : AUDIO_EXT.has(ext)
      ? 'audio'
      : VIDEO_EXT.has(ext)
        ? 'video'
        : ext === 'woff' || ext === 'woff2' || ext === 'otf' || ext === 'ttf'
          ? 'font'
          : 'other';

  return (
    <div className="asset-preview">
      <div className="editor-bar">
        <span className="file-path mono">
          <Icon name={kind === 'image' ? 'picture' : 'folder'} size={13} />
          {path}
        </span>
        <span className="spacer" />
        <span className="muted sm">{formatBytes(size)}</span>
        <span className="muted sm">{book.mediaTypeOfPath(path)}</span>
        <button className="btn ghost sm" onClick={onBack}>
          返回编辑
        </button>
      </div>

      <div className="asset-stage">
        {kind === 'image' && url && <img src={url} alt={basename(path)} />}
        {kind === 'audio' && url && <audio controls src={url} />}
        {kind === 'video' && url && <video controls src={url} />}
        {kind === 'font' && (
          <div className="asset-notice">
            <Icon name="code" size={26} />
            <b>字体文件</b>
            <p>字体通过 CSS 的 @font-face 引用，不能直接预览。</p>
            <code>{dirname(path)}</code>
          </div>
        )}
        {kind === 'other' && (
          <div className="asset-notice">
            <Icon name="folder" size={26} />
            <b>二进制资源</b>
            <p>这个类型无法在编辑器里预览，但仍会原样打包进 EPUB。</p>
          </div>
        )}
      </div>

      <div className="asset-foot">
        <span className="muted sm">
          删除后，引用了这个资源的章节可能显示空白；建议先在「文件」里确认没有引用。
        </span>
        <button className="btn danger sm" onClick={() => onDelete(path)}>
          <Icon name="trash" size={13} />
          从书中删除
        </button>
      </div>
    </div>
  );
}