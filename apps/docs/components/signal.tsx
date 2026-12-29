/** The rings behind the home page's headline, with visitors arriving on them. */
export function Signal() {
  return (
    <svg className="signal" viewBox="-300 -300 600 600" aria-hidden="true">
      <circle r="78" strokeOpacity="0.5" />
      <circle r="138" strokeOpacity="0.32" />
      <circle r="206" strokeOpacity="0.2" />
      <circle r="284" strokeOpacity="0.1" />
      <circle className="pulse" r="78" strokeOpacity="0" />
      <g fill="var(--brand)" stroke="none">
        <circle cx="105.7" cy="-88.7" r="5" opacity="0.9" />
        <circle cx="-193.6" cy="-70.5" r="5" opacity="0.6" />
        <circle cx="118.2" cy="168.7" r="5" opacity="0.7" />
        <circle cx="73.5" cy="-274.3" r="4" opacity="0.35" />
        <circle cx="-245.9" cy="142" r="4" opacity="0.45" />
      </g>
      <image
        href={`${import.meta.env.BASE_URL}favicon.svg`}
        x="-31"
        y="-31"
        width="62"
        height="62"
      />
    </svg>
  );
}
