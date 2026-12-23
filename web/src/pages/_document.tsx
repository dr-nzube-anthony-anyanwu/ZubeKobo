import { Head, Html, Main, NextScript } from "next/document";

export default function Document() {
  return (
    <Html lang="en-NG" data-theme="light">
      <Head>
        <meta name="description" content="ZubeKobo is a Nigerian banking simulation. Every kobo accounted for. Fictional funds only." />
        <meta name="theme-color" content="#063F36" />
        <meta name="referrer" content="no-referrer" />
        <link rel="icon" href="/preview/brand/icon.svg" type="image/svg+xml" />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
