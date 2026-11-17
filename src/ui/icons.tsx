interface IconProps {
  name: string;
  size?: number;
  className?: string;
}

const PATHS: Record<string, string[]> = {
  book: ['M5 4.5A1.5 1.5 0 0 1 6.5 3H19v18H6.5A1.5 1.5 0 0 1 5 19.5z', 'M9 3v18'],
  folder: ['M3 7.5A2.5 2.5 0 0 1 5.5 5h3.2l1.8 2h8A2.5 2.5 0 0 1 21 9.5v7A2.5 2.5 0 0 1 18.5 19h-13A2.5 2.5 0 0 1 3 16.5z'],
  file: ['M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z', 'M14 3v5h5'],
  code: ['M9 8l-4 4 4 4', 'M15 8l4 4-4 4'],
  image: ['M4 5h16v14H4z', 'M4 15.5l4-4 3.5 3.5L15 11l5 5', 'M9 9.2a1.2 1.2 0 1 1-2.4 0 1.2 1.2 0 0 1 2.4 0'],
  plus: ['M12 5v14', 'M5 12h14'],
  trash: ['M4 7h16', 'M9.5 7V5h5v2', 'M6.5 7l1 13h9l1-13'],
  up: ['M12 19V5', 'M6 11l6-6 6 6'],
  down: ['M12 5v14', 'M6 13l6 6 6-6'],
  chevronRight: ['M9 6l6 6-6 6'],
  chevronDown: ['M6 9l6 6 6-6'],
  chevronLeft: ['M15 6l-6 6 6 6'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  menu: ['M4 7h16', 'M4 12h16', 'M4 17h16'],
  info: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18', 'M12 11v6', 'M12 8h.01'],
  link: ['M10.5 13.5a4.5 4.5 0 0 0 6.4 0l2-2a4.5 4.5 0 0 0-6.4-6.4l-1 1', 'M13.5 10.5a4.5 4.5 0 0 0-6.4 0l-2 2a4.5 4.5 0 0 0 6.4 6.4l1-1'],
  undo: ['M9 14L4 9l5-5', 'M4 9h9.5a5.5 5.5 0 1 1 0 11H9'],
  redo: ['M15 14l5-5-5-5', 'M20 9h-9.5a5.5 5.5 0 1 0 0 11H15'],
  refresh: ['M20 12a8 8 0 1 1-2.4-5.7', 'M20 4v5h-5'],
  download: ['M12 4v11', 'M7.5 10.5L12 15l4.5-4.5', 'M5 20h14'],
  upload: ['M12 20V9', 'M7.5 13.5L12 9l4.5 4.5', 'M5 4h14'],
  check: ['M5 13l4 4L19 7'],
  list: ['M8.5 6h12', 'M8.5 12h12', 'M8.5 18h12', 'M3.6 6h.01', 'M3.6 12h.01', 'M3.6 18h.01'],
  listOrdered: ['M10 6h10', 'M10 12h10', 'M10 18h10', 'M4 5h1.6v4', 'M4 14.2c0-.9 1.6-1 1.6 0 0 .8-1.6 1.3-1.6 2.6h1.7'],
  quote: ['M9 6H5v6h4V6z', 'M9 12c0 3-1.5 4.6-4 5', 'M19 6h-4v6h4V6z', 'M19 12c0 3-1.5 4.6-4 5'],
  settings: ['M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4'],
  panel: ['M4 5h16v14H4z', 'M10 5v14'],
  edit: ['M4 20h4l10-10-4-4L4 16z', 'M14.5 5.5l4 4'],
  picture: ['M4 5h16v14H4z', 'M4 15.5l4-4 3.5 3.5L15 11l5 5'],
  sparkles: ['M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z'],
  save: ['M5 3h11l3 3v15H5z', 'M8 3v6h7V3', 'M8 14h8v7H8z'],
  export: ['M12 3v12', 'M8 11l4 4 4-4', 'M4 17v3h16v-3'],
  grid: ['M4 4h7v7H4z', 'M13 4h7v7h-7z', 'M4 13h7v7H4z', 'M13 13h7v7h-7z'],
  type: ['M5 6h14', 'M12 6v13', 'M9 19h6'],
  alignLeft: ['M4 6h16', 'M4 12h10', 'M4 18h13'],
  alignCenter: ['M4 6h16', 'M7 12h10', 'M5.5 18h13'],
  alignRight: ['M4 6h16', 'M10 12h10', 'M7 18h13'],
  indent: ['M10.5 6h9.5', 'M10.5 12h9.5', 'M10.5 18h9.5', 'M3 9l4 3-4 3'],
  outdent: ['M10.5 6h9.5', 'M10.5 12h9.5', 'M10.5 18h9.5', 'M7 9l-4 3 4 3'],
  checkCircle: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18', 'M8 12.5l2.5 2.5L16 9.5'],
  alert: ['M12 4l9 16H3z', 'M12 10v4', 'M12 17h.01'],
};

export function Icon({ name, size = 16, className }: IconProps) {
  const paths = PATHS[name] || PATHS.file;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {paths.map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}

export function fileIcon(path: string): string {
  const ext = (path.split('.').pop() || '').toLowerCase();
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif'].includes(ext)) return 'image';
  if (['css'].includes(ext)) return 'type';
  if (['xhtml', 'html', 'htm', 'xml', 'opf', 'ncx'].includes(ext)) return 'file';
  return 'file';
}
