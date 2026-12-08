import type { Variant } from '../../shared/variants';

interface GenericVariantArtProps {
  variant: Variant;
}

export function GenericVariantArt({ variant }: GenericVariantArtProps) {
  return (
    <svg
      className="variant-art"
      viewBox="0 0 160 160"
      role="img"
      aria-label={`Generic illustration for ${variant.title}`}
    >
      <circle cx="80" cy="80" r="77" fill="#F0EDFF" />
      <path d="M37 145c4-26 20-39 43-39s39 13 43 39" fill="#6853B8" />
      <path
        d="M48 69c0-29 13-46 32-46 24 0 34 19 34 46v14H48z"
        fill="#342C69"
      />
      <path d="M53 61c0-20 11-31 27-31 19 0 28 13 28 32v29c0 20-12 33-28 33S53 111 53 91z" fill="#FFDCC8" />
      <path d="M64 79h6m20 0h6" stroke="#382D5E" strokeLinecap="round" strokeWidth="4" />
      <path d="M70 97c6 7 15 7 21 0" fill="none" stroke="#B4577D" strokeLinecap="round" strokeWidth="3" />
      <path d="M52 119c9 8 17 11 28 11s20-3 29-11l7 26H44z" fill="#B5F4F7" />
      {renderAccessory(variant.sample)}
    </svg>
  );
}

function renderAccessory(sample: Variant['sample']) {
  switch (sample) {
    case 'glasses':
      return (
        <g fill="none" stroke="#10C6DE" strokeWidth="4">
          <circle cx="67" cy="80" r="12" />
          <circle cx="95" cy="80" r="12" />
          <path d="M79 80h4" />
        </g>
      );
    case 'crown':
      return <path d="m60 50 9 8 11-13 11 13 9-8-4 18H64z" fill="#FFC56D" stroke="#E59C3E" strokeLinejoin="round" strokeWidth="3" />;
    case 'cowboy':
      return <path d="M42 57c5-7 14-10 38-10s33 3 38 10c-12 5-64 5-76 0Zm21-7 4-13c7-4 18-4 26 0l4 13" fill="#AA86EF" stroke="#58489C" strokeLinejoin="round" strokeWidth="4" />;
    case 'hero':
      return <path d="m54 78 8-7h38l8 7-8 9H62z" fill="#2AC8DF" stroke="#287EB4" strokeLinejoin="round" strokeWidth="3" />;
    case 'chef':
      return <path d="M58 45c-8-13 5-22 13-15 3-13 20-13 22 0 11-6 21 4 14 15v9H58z" fill="#FFF" stroke="#B5A9DF" strokeWidth="4" />;
    case 'party':
      return (
        <g>
          <path d="m66 48 15-31 16 31z" fill="#F07BA8" stroke="#C54E83" strokeLinejoin="round" strokeWidth="3" />
          <circle cx="81" cy="17" r="4" fill="#FFC56D" />
          <path d="M67 56h29" stroke="#10C6DE" strokeLinecap="round" strokeWidth="4" />
        </g>
      );
    case 'classic':
      return <path d="M55 60c4-20 14-30 27-30 14 0 24 10 27 30" fill="none" stroke="#10C6DE" strokeLinecap="round" strokeWidth="4" />;
  }
}
