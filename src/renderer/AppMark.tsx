import logoUrl from '../../resources/logo.svg';

/** The app's mark, from the same SVG the app and tray icons are rendered from. */
export function AppMark({ size = 36 }: { size?: number }) {
  return <img className="mark" src={logoUrl} width={size} height={size} alt="" draggable={false} />;
}
