import { state, getProjectMedia, getPlaygroundMedia, getCoverMedia, ASSET_BASE } from './state.js';

const BASE_URL = 'https://ferdinandovirno.it';

function toAbsoluteSeoUrl(assetRelOrAbs) {
    const clean = assetRelOrAbs.startsWith(ASSET_BASE)
        ? assetRelOrAbs.slice(ASSET_BASE.length)
        : assetRelOrAbs.replace(/^\/+/, '');
    return `${BASE_URL}/${clean.replace(/ /g, '%20')}`;
}

export const SEOManager = {
    update(page, data = null) {
        let title = 'Ferdinando Virno — Design Sistemico e Comunicazione Visiva | Portfolio';
        let description = 'Portfolio di Ferdinando Virno, designer sistemico e comunicatore visivo con base a Roma. Progetti di design per la comunità, branding ed editoria.';
        let keywords = 'Ferdinando Virno, Portfolio, Design Sistemico, Design per la Comunità, Comunicazione Visiva';
        let ogImage = `${BASE_URL}/Personal%20Branding/FOTO-BIO.webp`;

        const strippedPath = ASSET_BASE !== '/' && window.location.pathname.startsWith(ASSET_BASE.replace(/\/+$/, ''))
            ? (window.location.pathname.slice(ASSET_BASE.replace(/\/+$/, '').length) || '/')
            : window.location.pathname;
        const cleanPath = strippedPath === '/' ? '/' : strippedPath.replace(/\/+$/, '');
        const url = `${BASE_URL}${cleanPath}`;

        const bioText = state.bioData && state.bioData.bio ? state.bioData.bio : description;

        let schema = {
            "@context": "https://schema.org",
            "@type": "Person",
            "@id": `${BASE_URL}/#person`,
            "name": "Ferdinando Virno",
            "url": `${BASE_URL}/`,
            "jobTitle": "Designer Sistemico e Comunicatore Visivo",
            "description": bioText,
            "image": ogImage,
            "birthPlace": {
                "@type": "Place",
                "name": "Salerno, Campania, Italia"
            },
            "homeLocation": {
                "@type": "Place",
                "name": "Roma, Lazio, Italia"
            },
            "knowsAbout": [
                "Design Sistemico",
                "Comunicazione Visiva",
                "Design per la Comunità",
                "Branding",
                "Editoria"
            ],
            "sameAs": [
                "https://www.linkedin.com/in/ferdinando-virno-62528b218/",
                "https://www.instagram.com/ferd.esign/"
            ]
        };

        if ((page === 'progetto' || page === 'archivio_progetto') && data) {
            title = page === 'archivio_progetto'
                ? `${data.titolo} — Archivio | Ferdinando Virno`
                : `${data.titolo} — Ferdinando Virno`;
            description = data.descrizione || description;
            keywords = data.metadati && data.metadati.progetto ? data.metadati.progetto.join(', ') : keywords;

            const media = getProjectMedia(data, state.portfolioStruttura);
            const cover = getCoverMedia(media);
            if (cover && cover.type === 'image') {
                ogImage = toAbsoluteSeoUrl(cover.path);
            }

            schema = {
                "@context": "https://schema.org",
                "@type": "CreativeWork",
                "name": data.titolo,
                "author": {
                    "@type": "Person",
                    "name": "Ferdinando Virno",
                    "url": `${BASE_URL}/`
                },
                "description": description,
                "image": ogImage,
                "url": url,
                "datePublished": (data.metadati && data.metadati.anno ? data.metadati.anno : "").toString()
            };
        } else if (page === 'playground_progetto' && data) {
            title = `${data.titolo} — Playground | Ferdinando Virno`;
            description = data.descrizione || description;
            keywords = data.metadati && data.metadati.progetto ? data.metadati.progetto.join(', ') : keywords;

            const media = getPlaygroundMedia(data, state.playgroundStruttura);
            const cover = getCoverMedia(media);
            if (cover && cover.type === 'image') {
                ogImage = toAbsoluteSeoUrl(cover.path);
            }

            schema = {
                "@context": "https://schema.org",
                "@type": "CreativeWork",
                "name": data.titolo,
                "author": {
                    "@type": "Person",
                    "name": "Ferdinando Virno",
                    "url": `${BASE_URL}/`
                },
                "description": description,
                "image": ogImage,
                "url": url,
                "datePublished": (data.metadati && data.metadati.anno ? data.metadati.anno : "").toString()
            };
        } else if (page === 'playground') {
            title = 'Playground — Ferdinando Virno';
            description = 'Esperimenti visivi, creative coding e prototipi interattivi di Ferdinando Virno.';
        } else if (page === 'archivio') {
            title = 'Archivio — Ferdinando Virno';
            description = 'Archivio completo di progetti, manifesti e sperimentazioni Playground di Ferdinando Virno.';
        } else if (page === 'contatti' || page === 'about') {
            title = 'About — Ferdinando Virno';
            description = 'Biografia, percorso e approccio di Ferdinando Virno, designer sistemico per la comunità e comunicatore visivo.';
        }

        document.title = title;

        const setMeta = (selector, value) => {
            const el = document.querySelector(selector);
            if (el) el.content = value;
        };

        setMeta('meta[name="description"]', description);
        setMeta('meta[name="keywords"]', keywords);
        setMeta('meta[property="og:title"]', title);
        setMeta('meta[property="og:description"]', description);
        setMeta('meta[property="og:image"]', ogImage);
        setMeta('meta[property="og:url"]', url);
        setMeta('meta[name="twitter:title"]', title);
        setMeta('meta[name="twitter:description"]', description);
        setMeta('meta[name="twitter:image"]', ogImage);

        const canonical = document.querySelector('link[rel="canonical"]');
        if (canonical) canonical.href = url;

        const schemaScript = document.getElementById('schema-ld');
        if (schemaScript) schemaScript.textContent = JSON.stringify(schema, null, 2);
    }
};
