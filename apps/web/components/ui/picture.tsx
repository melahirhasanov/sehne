import type { ImageRef } from '@sehne/shared';

/** API şəkli 480, 960 və 1920 piksel enində hazır saxlayır, brauzer ekrana uyğununu seçir. */
export function Picture({ image, alt, sizes, className, eager }: { image: Omit<ImageRef, 'alt'>; alt: string; sizes: string; className?: string; eager?: boolean }) {
  const url = (width: number) => `/api/v1/media/${image.id}/${width}`;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- ölçülər yükləmə zamanı hazırlanıb, ikinci emal lazım deyil
    <img src={url(image.widths.at(-1)!)} srcSet={image.widths.map((width) => `${url(width)} ${width}w`).join(', ')} sizes={sizes} width={image.width} height={image.height} alt={alt} className={className} loading={eager ? 'eager' : 'lazy'} fetchPriority={eager ? 'high' : undefined} decoding="async" />
  );
}
