/** 견적서 쪽의 머리·꼬리·로고 (DocPages, KindPages, PdPages 가 같이 쓴다) */
import { inkOn, type DocHead, type QuoteStyle } from "@/lib/quote-doc";

export function Logo({ style }: { style: QuoteStyle }) {
  if (style.logo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="qd__logo" src={style.logo} alt={style.supplier.name || "기관 로고"} />;
  }
  return <span className="qd__logotext">{style.supplier.name || "기관명"}</span>;
}

export function Head({ head, style, right }: { head: DocHead; style: QuoteStyle; right: React.ReactNode }) {
  return (
    <header className="qd__head" data-pos={style.logoPos}>
      <Logo style={style} />
      <div className="qd__meta">{right}</div>
    </header>
  );
}

export function Foot({ label, i, total }: { label: string; i: number; total: number }) {
  return (
    <footer className="qd__foot">
      <span>{label}</span>
      <span className="qd__num">{i} / {total}</span>
    </footer>
  );
}

export function brandVars(style: QuoteStyle): React.CSSProperties {
  const c = style.brandColor && /^#[0-9a-f]{6}$/i.test(style.brandColor) ? style.brandColor : "#1b1b19";
  return { ["--qd-brand" as string]: c, ["--qd-on" as string]: inkOn(c) };
}
