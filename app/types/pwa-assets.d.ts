// O plugin gerado pelo @vite-pwa/nuxt importa este módulo virtual. A declaração original é do
// vite-plugin-pwa, que o npm instala dentro do @vite-pwa/nuxt, onde o TypeScript não a acha.
declare module 'virtual:pwa-assets/icons' {
  import type { AppleSplashScreenLink, FaviconLink, HtmlLink, IconAsset } from '@vite-pwa/assets-generator/api'

  type Icones<T extends HtmlLink> = Record<string, Omit<IconAsset<T>, 'buffer'>>

  export const pwaAssetsIcons: {
    favicon: Icones<FaviconLink>
    transparent: Icones<HtmlLink>
    maskable: Icones<HtmlLink>
    apple: Icones<HtmlLink>
    appleSplashScreen: Icones<AppleSplashScreenLink>
  }
}
