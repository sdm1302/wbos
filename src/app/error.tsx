'use client';
export default function ErrorPage({reset}:{reset:()=>void}) {return <main className="info-page"><h1>A small interruption.</h1><p>We couldn’t load this page. Please try again. If it continues, check the service configuration.</p><button className="primary-button" onClick={reset}>Try again</button></main>}
