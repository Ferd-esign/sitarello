// Stato globale e helper media
export const ASSET_BASE = new URL('../', import.meta.url).pathname;

export function assetPath(relPath) {
    if (!relPath) return '';
    if (/^(?:https?:)?\/\//i.test(relPath) || relPath.startsWith('data:')) return relPath;
    if (ASSET_BASE !== '/' && relPath.startsWith(ASSET_BASE)) return relPath;
    return `${ASSET_BASE}${relPath.replace(/^\/+/, '')}`;
}

export const state = {
    progettiData: [],
    bioData: {},
    portfolioStruttura: [],
    playgroundData: [],
    playgroundStruttura: [],
    manifestiData: [],
    manifestiStruttura: []
};

// Helper per verificare se un file è un video
export function isMediaTypeVideo(fileName) {
    const lower = fileName.toLowerCase();
    return lower.endsWith('.mp4') || lower.endsWith('.webm') || lower.endsWith('.mov') || lower.endsWith('.m4v') || lower.endsWith('.avi');
}

// Helper per mappare i media di ciascun progetto dalla struttura dei file
export function getProjectMedia(project, struttura) {
    if (!project || !project.cartella) return [];
    const cartellaLower = project.cartella.toLowerCase();
    const idLower = (project.id || '').toLowerCase();
    const portfolio = struttura || state.portfolioStruttura;

    // 1. Gestione cartella "Tesi" (Intrecci Narrativi e sottoprogetti INTRECCI, CUNTI, NODI)
    const isTesi = cartellaLower === 'tesi' || cartellaLower === 'nlm' || idLower === 'nlm' ||
        cartellaLower === 'marathia' || cartellaLower === 'nodi' || idLower === 'marathia' ||
        cartellaLower === 'cunti' || idLower === 'cunti' || cartellaLower === 'intrecci';

    if (isTesi) {
        const tesiFolder = portfolio.find(item => item.Cartella.toLowerCase() === 'tesi');
        if (tesiFolder) {
            let matchedFiles = [];
            tesiFolder.File.forEach(fileName => {
                const fileNameLower = fileName.toLowerCase();
                let isMatch = false;

                if (cartellaLower === 'nlm' || cartellaLower === 'tesi' || idLower === 'nlm') {
                    isMatch = true;
                } else if (cartellaLower === 'marathia' || cartellaLower === 'nodi' || idLower === 'marathia') {
                    isMatch = fileNameLower.includes('marathia') || fileNameLower.includes('nodi');
                } else if (cartellaLower === 'cunti' || idLower === 'cunti') {
                    isMatch = fileNameLower.includes('cunti');
                } else if (cartellaLower === 'intrecci') {
                    isMatch = fileNameLower.includes('intrecci') || fileNameLower.includes('nlm');
                }

                if (isMatch) {
                    matchedFiles.push({
                        name: fileName,
                        path: assetPath(`Progetti/Tesi/${fileName}`),
                        type: isMediaTypeVideo(fileName) ? 'video' : 'image'
                    });
                }
            });
            return matchedFiles;
        }
    }

    // 2. Cerca una cartella in portfolio-struttura che corrisponda alla cartella del progetto
    const folderMatch = portfolio.find(item => {
        const itemLower = item.Cartella.toLowerCase();
        return itemLower === cartellaLower ||
            cartellaLower.includes(itemLower) ||
            itemLower.includes(cartellaLower);
    });

    if (folderMatch) {
        const physicalFolder = folderMatch.CartellaFisica || folderMatch.Cartella;
        return folderMatch.File.map(fileName => ({
            name: fileName,
            path: assetPath(`Progetti/${physicalFolder}/${fileName}`),
            type: isMediaTypeVideo(fileName) ? 'video' : 'image'
        }));
    }

    // 3. Fallback: cerca per nome file in tutte le cartelle
    const matchedFiles = [];
    portfolio.forEach(item => {
        const physicalFolder = item.CartellaFisica || item.Cartella;
        item.File.forEach(fileName => {
            const fileNameLower = fileName.toLowerCase();
            if (fileNameLower.includes(cartellaLower)) {
                matchedFiles.push({
                    name: fileName,
                    path: assetPath(`Progetti/${physicalFolder}/${fileName}`),
                    type: isMediaTypeVideo(fileName) ? 'video' : 'image'
                });
            }
        });
    });

    return matchedFiles;
}

// Helper: trova la copertina di un progetto (file contenente 'copertina', case-insensitive)
export function getCoverMedia(media) {
    if (!media || media.length === 0) return null;
    const copertina = media.find(m =>
        m.name.toLowerCase().includes('copertina')
    );
    if (copertina) return copertina;
    return media[0] || null;
}

// Helper: recupera i media di un progetto dal playground (path base: Playground/{Cartella}/)
export function getPlaygroundMedia(project, struttura) {
    if (!project || !project.cartella) return [];
    const cartellaLower = project.cartella.toLowerCase();
    const pgStruttura = struttura || state.playgroundStruttura;

    const folderMatch = pgStruttura.find(item =>
        item.Cartella.toLowerCase() === cartellaLower ||
        cartellaLower.includes(item.Cartella.toLowerCase()) ||
        item.Cartella.toLowerCase().includes(cartellaLower)
    );

    if (folderMatch) {
        return folderMatch.File.map(fileName => ({
            name: fileName,
            path: assetPath(`Playground/${folderMatch.Cartella}/${fileName}`),
            type: isMediaTypeVideo(fileName) ? 'video' : 'image'
        }));
    }

    return [];
}

// Caricamento asincrono iniziale dei dati JSON
export async function loadAppData() {
    const [progettiRes, strutturaRes, bioRes, playgroundRes, playgroundStrutturaRes, manifestiRes, manifestiStrutturaRes] = await Promise.all([
        fetch(assetPath('Progetti/progetti-data.json')),
        fetch(assetPath('Progetti/portfolio-struttura.json')),
        fetch(assetPath('Personal Branding/BIO-ABOUT-US.json')),
        fetch(assetPath('Playground/playground-data.json')).catch(() => ({ json: async () => [] })),
        fetch(assetPath('Playground/struttura-playground.json')).catch(() => ({ json: async () => [] })),
        fetch(assetPath('Manifesti/manifesti-data.json')).catch(() => ({ json: async () => [] })),
        fetch(assetPath('Manifesti/struttura-manifesti.json')).catch(() => ({ json: async () => [] }))
    ]);

    state.progettiData = await progettiRes.json();
    state.portfolioStruttura = await strutturaRes.json();
    state.bioData = await bioRes.json();
    state.playgroundData = await playgroundRes.json();
    state.playgroundStruttura = await playgroundStrutturaRes.json();
    state.manifestiData = await manifestiRes.json();
    state.manifestiStruttura = await manifestiStrutturaRes.json();

    // Auto-discovery lato client: aggiunge dinamicamente cartelle non ancora descritte
    if (Array.isArray(state.playgroundStruttura)) {
        state.playgroundStruttura.forEach(item => {
            const folder = item.Cartella;
            const exists = state.playgroundData.some(p => p.cartella.toLowerCase() === folder.toLowerCase() || p.id.toLowerCase() === folder.toLowerCase());
            if (!exists) {
                const formattedTitle = folder.charAt(0).toUpperCase() + folder.slice(1).replace(/[-_]/g, ' ');
                state.playgroundData.push({
                    id: folder.toLowerCase(),
                    cartella: folder,
                    titolo: formattedTitle,
                    titoloEvocativo: "Esperimento di codice",
                    descrizione: `Progetto sperimentale della sezione Playground: ${formattedTitle}.`,
                    url: assetPath(`Playground/${folder}/index.html`),
                    metadati: {
                        progetto: ["Interactive", "Creative Coding"],
                        anno: new Date().getFullYear()
                    }
                });
            }
        });
    }

    return state;
}
