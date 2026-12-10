const fs = require('fs');
const path = require('path');

const BASE_URL = 'https://ferdinandovirno.it'; // Modifica se l'URL definitivo cambia

function generateSitemap() {
    console.log("Generazione Sitemap in corso...");

    // Carica dati
    const ferdDir = path.join(__dirname, '..', 'ferd');
    const progettiPath = path.join(ferdDir, 'Progetti', 'progetti-data.json');
    const playgroundPath = path.join(ferdDir, 'Playground', 'playground-data.json');

    let progetti = [];
    let playground = [];

    if (fs.existsSync(progettiPath)) {
        progetti = JSON.parse(fs.readFileSync(progettiPath, 'utf-8'));
    }
    if (fs.existsSync(playgroundPath)) {
        playground = JSON.parse(fs.readFileSync(playgroundPath, 'utf-8'));
    }

    const today = new Date().toISOString().split('T')[0];

    // Url statici (isolati: Ferdinando Virno Portfolio)
    let urls = [
        { loc: `${BASE_URL}/`, priority: '1.0' },
        { loc: `${BASE_URL}/archivio`, priority: '0.8' },
        { loc: `${BASE_URL}/playground`, priority: '0.8' },
        { loc: `${BASE_URL}/about`, priority: '0.8' },
        { loc: `${BASE_URL}/contatti`, priority: '0.8' }
    ];

    // Progetti principali
    progetti.forEach(p => {
        urls.push({
            loc: `${BASE_URL}/${p.id}`,
            priority: '0.9'
        });
        if (p.sottoprogetti) {
            p.sottoprogetti.forEach(sub => {
                urls.push({
                    loc: `${BASE_URL}/${sub.id}`,
                    priority: '0.8'
                });
            });
        }
    });

    // Progetti Playground (esclude progetti scollegati come convertotore)
    const excludedPlaygroundIds = new Set(['convertotore']);
    playground.forEach(p => {
        if (excludedPlaygroundIds.has((p.id || '').toLowerCase())) return;
        urls.push({
            loc: `${BASE_URL}/${p.id}`,
            priority: '0.8'
        });
    });

    let sitemapContent = `<?xml version="1.0" encoding="UTF-8"?>\n`;
    sitemapContent += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`;

    urls.forEach(u => {
        sitemapContent += `  <url>\n`;
        sitemapContent += `    <loc>${u.loc}</loc>\n`;
        sitemapContent += `    <lastmod>${today}</lastmod>\n`;
        sitemapContent += `    <priority>${u.priority}</priority>\n`;
        sitemapContent += `  </url>\n`;
    });

    sitemapContent += `</urlset>`;

    fs.writeFileSync(path.join(__dirname, '..', 'ferd', 'sitemap.xml'), sitemapContent, 'utf-8');
    console.log("sitemap.xml generato con successo in ferd/!");
}

function generateRobots() {
    console.log("Generazione Robots in corso...");
    const robotsContent = `User-agent: *\nAllow: /\nDisallow: /Playground/CONVERTOTORE/\nDisallow: /convertotore\n\nSitemap: ${BASE_URL}/sitemap.xml\n`;
    fs.writeFileSync(path.join(__dirname, '..', 'ferd', 'robots.txt'), robotsContent, 'utf-8');
    console.log("robots.txt generato con successo in ferd/!");
}

generateSitemap();
generateRobots();
