// ============================================================
// ia.js : créer une fiche (recette, cocktail) avec l'IA Gemini (Google)
// à partir de photos et / ou d'un texte collé.
// Ce fichier ne s'occupe pas de l'affichage (voir app.js) :
// 1. la clé et le modèle Gemini (gardés sur l'appareil) ;
// 2. réduire les photos dans le navigateur avant l'envoi ;
// 3. appeler Gemini (une seule requête avec tout) ;
// 4. vérifier et nettoyer la réponse.
// Chargé après recettes.js et avant app.js (voir index.html).
//
// Sécurité :
// - la clé est envoyée dans l'en-tête « x-goog-api-key », jamais dans
//   l'adresse ; elle n'apparaît dans aucun message ni aucun journal ;
// - rien n'est envoyé sans un appui sur « Analyser » ou « Revérifier » ;
// - tout le texte renvoyé par Gemini est nettoyé (aucun HTML) et
//   affiché avec textContent par app.js.
// ============================================================

// --- 1. Clé et modèle -------------------------------------------
const CLE_GEMINI = "toque-tonic-cle-gemini";
const CLE_MODELE_GEMINI = "toque-tonic-modele-gemini";
// Rapide et peu coûteux ; modifiable dans Réglages → IA (Gemini).
// v1.27 : « gemini-3.5-flash » mettait 110 à 200 s pour une recette
// (test du 18/12/2026), « gemini-3.5-flash-lite » environ 5 s.
const MODELE_GEMINI_DEFAUT = "gemini-3.5-flash-lite";
const ANCIEN_MODELE_DEFAUT = "gemini-3.5-flash";
const CLE_MODELE_MIGRE = "toque-tonic-modele-gemini-migre-v1-27";

// Une seule fois : l'ancien modèle par défaut, enregistré tel quel dans les
// Réglages, passe au nouveau (un autre modèle choisi à la main ne change pas)
try {
  if (!localStorage.getItem(CLE_MODELE_MIGRE)) {
    if (localStorage.getItem(CLE_MODELE_GEMINI) === ANCIEN_MODELE_DEFAUT) {
      localStorage.setItem(CLE_MODELE_GEMINI, MODELE_GEMINI_DEFAUT);
    }
    localStorage.setItem(CLE_MODELE_MIGRE, "1");
  }
} catch {
  // mémoire indisponible : rien à faire
}
const ADRESSE_GEMINI = "https://generativelanguage.googleapis.com/v1beta/models/";
// Vidéos (v1.36) : envoi direct jusqu'à 14 Mo, sinon dépôt chez Google
// (service de fichiers de Gemini, effacé juste après l'analyse)
const ADRESSE_DEPOT_GEMINI = "https://generativelanguage.googleapis.com/upload/v1beta/files";
const ADRESSE_FICHIERS_GEMINI = "https://generativelanguage.googleapis.com/v1beta/";
const VIDEO_MAX_DIRECT = 14 * 1024 * 1024;
const VIDEO_MAX = 100 * 1024 * 1024;
const DELAI_GEMINI = 90000; // 90 secondes (texte long à traduire : 45 s ne suffisaient pas, v1.26)

const LIMITES_IA = {
  photos: 6,
  cote: 1600,                       // côté le plus long des photos envoyées
  qualite: 0.8,                     // JPEG
  tailleTotale: 8 * 1024 * 1024,    // ~8 Mo pour toutes les photos
  texte: 20000,                     // caractères du texte collé
  coteGardee: 1200,                 // photo de la fiche (vignette, photo gardée)
  qualiteGardee: 0.8,
  avertissements: 12,
  longueurAvertissement: 400,
  longueurNotes: 1000,
};

function lireCleGemini() {
  try {
    return localStorage.getItem(CLE_GEMINI) || "";
  } catch {
    return "";
  }
}

function lireModeleGemini() {
  try {
    return localStorage.getItem(CLE_MODELE_GEMINI) || MODELE_GEMINI_DEFAUT;
  } catch {
    return MODELE_GEMINI_DEFAUT;
  }
}

// « models/gemini-3.5-flash » ou « gemini-3.5-flash » → « gemini-3.5-flash » ;
// null si le nom contient des caractères inattendus
function nettoyerNomModele(texte) {
  const nom = String(texte || "").trim().replace(/^models\//, "");
  return /^[a-z0-9][a-z0-9.\-]{0,79}$/i.test(nom) ? nom : null;
}

// Une erreur avec un code simple (« cle », « quota »…) : app.js en tire
// un message clair. Jamais de détail technique, jamais la clé.
class ErreurIa extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

const MESSAGE_ILLISIBLE = "Je n'ai pas réussi à lire cette recette, réessaie avec des photos plus nettes.";
const MESSAGES_IA = {
  "pas-de-cle": "Ajoute d'abord ta clé Gemini dans Réglages → IA (Gemini).",
  cle: "Gemini refuse la clé enregistrée. Vérifie-la dans Réglages → IA (Gemini).",
  quota: "Limite d'utilisation de Gemini atteinte (quota). Réessaie dans un moment ou demain.",
  modele: "Le modèle Gemini choisi n'existe pas (ou plus). Changez-le dans Réglages → IA (Gemini).",
  region: "Gemini refuse la demande avec cette clé (offre non disponible pour ce compte ou ce pays).",
  surcharge: "Gemini est surchargé pour le moment. Réessaie dans quelques instants.",
  reseau: "Impossible de joindre Gemini. Vérifie la connexion internet.",
  delai: "Gemini n'a pas répondu dans les 90 secondes. Réessaie dans un moment (avec moins de photos s'il y en a beaucoup).",
  annule: "Analyse annulée. Rien n'a été perdu.",
  requete: "Gemini n'a pas accepté la demande. Essaie avec d'autres photos ou un texte plus court.",
  image: "Impossible de lire cette image sur cet appareil (format non pris en charge).",
  illisible: MESSAGE_ILLISIBLE,
  video: "Je n'ai pas pu lire la vidéo de cette publication. Fais des captures d'écran et ajoute-les avec « Ajouter une photo ».",
};
const messageIa = (erreur) => MESSAGES_IA[erreur && erreur.code] || MESSAGE_ILLISIBLE;

// --- 2. Réduire une photo -----------------------------------------
// Redessine l'image dans un « canvas » (une zone de dessin invisible) au
// plus « cote » pixels de côté, puis l'enregistre en JPEG. Résultat : un
// fichier bien plus léger (souvent 200 à 500 Ko au lieu de 3 à 5 Mo).
async function reduireImage(source, cote, qualite) {
  let image = null;
  let adresse = null;
  try {
    try {
      // « from-image » : respecte le sens de la photo (portrait / paysage)
      image = await createImageBitmap(source, { imageOrientation: "from-image" });
    } catch {
      // Vieux navigateur : on passe par une balise <img>
      adresse = URL.createObjectURL(source);
      image = new Image();
      image.src = adresse;
      await image.decode();
    }
    const largeur = image.naturalWidth || image.width;
    const hauteur = image.naturalHeight || image.height;
    if (!largeur || !hauteur) throw new ErreurIa("image");
    const echelle = Math.min(1, cote / Math.max(largeur, hauteur));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(largeur * echelle));
    canvas.height = Math.max(1, Math.round(hauteur * echelle));
    const dessin = canvas.getContext("2d");
    dessin.fillStyle = "#ffffff"; // fond blanc sous une image transparente (PNG)
    dessin.fillRect(0, 0, canvas.width, canvas.height);
    dessin.drawImage(image, 0, 0, canvas.width, canvas.height);
    const fichier = await new Promise((ok) => canvas.toBlob(ok, "image/jpeg", qualite));
    if (!fichier) throw new ErreurIa("image");
    return fichier;
  } catch (erreur) {
    throw erreur instanceof ErreurIa ? erreur : new ErreurIa("image");
  } finally {
    if (image && typeof image.close === "function") image.close();
    if (adresse) URL.revokeObjectURL(adresse);
  }
}

// Fichier → texte « data:image/jpeg;base64,… »
function fichierEnDataUrl(fichier) {
  return new Promise((ok, echec) => {
    const lecteur = new FileReader();
    lecteur.onload = () => ok(String(lecteur.result));
    lecteur.onerror = () => echec(new ErreurIa("image"));
    lecteur.readAsDataURL(fichier);
  });
}

// Photo gardée dans la fiche : réduite (JPEG), rangée ensuite dans
// IndexedDB par app.js (photos.js). Lance ErreurIa("image") si illisible.
async function photoPourFiche(fichier) {
  return reduireImage(fichier, LIMITES_IA.coteGardee, LIMITES_IA.qualiteGardee);
}

// --- 3. Appeler Gemini --------------------------------------------
// Forme exacte de la réponse demandée à Gemini (JSON strict)
const SCHEMA_FICHE_IA = {
  type: "OBJECT",
  properties: {
    type: { type: "STRING", enum: ["recette", "cocktail"] },
    titre: { type: "STRING" },
    portions: { type: "INTEGER", nullable: true },
    tempsPreparation: { type: "INTEGER", nullable: true, description: "en minutes" },
    tempsCuisson: { type: "INTEGER", nullable: true, description: "en minutes (recette seulement)" },
    verre: { type: "STRING" },
    methode: { type: "STRING" },
    alcoolBase: { type: "STRING" },
    ingredients: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          quantite: { type: "NUMBER", nullable: true },
          unite: { type: "STRING" },
          nom: { type: "STRING" },
        },
        required: ["quantite", "unite", "nom"],
        propertyOrdering: ["quantite", "unite", "nom"],
      },
    },
    etapes: { type: "ARRAY", items: { type: "STRING" } },
    notes: { type: "STRING" },
    avertissements: { type: "ARRAY", items: { type: "STRING" } },
    manquants: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: ["type", "titre", "portions", "tempsPreparation", "tempsCuisson", "verre", "methode",
    "alcoolBase", "ingredients", "etapes", "notes", "avertissements", "manquants"],
  propertyOrdering: ["type", "titre", "portions", "tempsPreparation", "tempsCuisson", "verre", "methode",
    "alcoolBase", "ingredients", "etapes", "notes", "avertissements", "manquants"],
};

// Règles communes aux deux consignes (format de la réponse)
const REGLES_FORMAT_IA = `Règles de format :
- Réponds uniquement avec le JSON demandé, en français (garde le nom d'origine de la recette).
- Information absente ou illisible : "" pour un texte, null pour un nombre, [] pour une liste. Ne devine jamais.
- ingredients : un objet par ingrédient. "quantite" est un nombre (1/2 → 0.5 ; 1 1/2 → 1.5) ou null s'il n'y a pas de quantité. Pour une fourchette (« 2 à 3 ») ou une dose vague (« une poignée », « une grosse cuillère », « un filet »), mets "quantite" à null, "unite" à "" et écris toute la dose dans "nom", sans « de » au début (« 2 à 3 gousses d'ail », « une poignée de persil frais haché », « 1 grosse c. à soupe d'ail émincé ») ; une dose vague va aussi dans "manquants". "unite" : l'unité (g, kg, ml, cl, l, c. à café, c. à soupe, pincée…) ou "". "nom" : la suite, comme on l'écrirait après l'unité (« de farine », « œufs »).
- Unités : pour une recette, uniquement des unités métriques (g, kg, ml, cl, l) ; convertis les livres (lb : 1 lb = 450 g), les onces (oz : 1 oz = 28 g) et les tasses (cups : 1 cup = 240 ml). Pour un cocktail, les dosages en onces (oz : 1 oz = 3 cl).
- etapes : une étape par élément, dans l'ordre, sans numéro au début, chacune avec une vraie action de préparation (pas d'étape « Servir », « Déguster » ou « Bon appétit » seule). Un titre de partie s'écrit "# Titre", en français.
- Temps en minutes. portions : nombre de personnes (ou de verres pour un cocktail).
- Recette : "verre", "methode" et "alcoolBase" vides. Cocktail : "tempsCuisson" à null ; "verre" (tumbler, coupe…), "methode" (shaker, direct dans le verre, verre à mélange…), "alcoolBase" (rhum, gin…).
- notes : conseils, variantes ou remarques présents dans les sources, sinon "".
- avertissements : phrases courtes en français (texte illisible, information douteuse, conflit…), sinon [].
- manquants : une phrase courte par information utile absente ou imprécise dans les sources, que la personne devra compléter elle-même : dose absente ou vague (« poignée », « grosse cuillère », « selon le goût »), temps de cuisson ou température du four non indiqués, nombre de portions inconnu, étape sous-entendue (par exemple la cuisson des pâtes). Exemple : « Dose de persil imprécise (« une poignée ») ». Relis chaque ingrédient : chaque dose vague ou absente doit avoir sa phrase. Ne complète jamais toi-même ces informations. Rien ne manque : [].`;

// Ajout à la consigne quand le texte vient d'une publication Instagram ou Facebook
const CONSIGNE_RESEAU_SOCIAL_IA = `Le texte collé est la légende d'une publication Instagram ou Facebook.
- Ignore tout ce qui n'est pas la recette : émojis, hashtags, mentions (@…), appels à commenter, à partager ou à s'abonner, lignes de points ou de séparation, phrases publicitaires.
- Calories, macros (protéines, glucides, lipides) et conseils de l'auteur vont dans "notes", jamais dans les ingrédients.
- Écris toute la fiche en français, même si la publication est dans une autre langue ; garde le nom d'origine de la recette dans le titre si c'est un nom propre ou connu, sinon traduis-le.
- Unités : tsp ou teaspoon → c. à café ; tbsp ou tablespoon → c. à soupe ; garde g, kg, ml, cl, l tels quels.
- ingredients : un ingrédient par élément, avec sa dose dès qu'elle est écrite quelque part (dans la liste ou au milieu d'une phrase). Une précision (« coupé en dés », « ou paprika fumé ») reste dans "nom".
- etapes : réécris la préparation en étapes claires, à l'infinitif (« Faire revenir les lardons »), une action par étape, en gardant les temps, les feux et les températures indiqués. Si la recette a plusieurs parties (par exemple une sauce et une garniture), commence chaque partie par un titre "# Nom de la partie", traduit en français (« Honey Garlic Chicken » → « # Poulet au miel et à l'ail »). « Serve & enjoy » ou « Bon appétit » ne font pas une étape.
- N'invente aucune dose, aucun temps, aucune étape : ce qui manque va dans "manquants". Une étape sous-entendue (par exemple cuire les pâtes) n'est pas ajoutée à "etapes" : elle est seulement signalée dans "manquants".`;

const CONSIGNE_ANALYSE_IA = `Tu lis une recette de cuisine ou de cocktail à partir de photos et / ou d'un texte collé.
Ces éléments décrivent une seule recette (ou un seul cocktail). Fusionne-les, ne duplique pas les informations, et n'invente rien.
En cas de contradiction entre une photo et le texte collé, garde la valeur du texte collé et signale le conflit dans "avertissements".
${REGLES_FORMAT_IA}`;

const CONSIGNE_REVERIFICATION_IA = `Voici une fiche de recette (ou de cocktail) au format JSON, déjà relue par une personne.
Corrige les fautes d'orthographe, harmonise les unités (recette : g, kg, ml, cl, l, c. à café, c. à soupe… ; cocktail : oz), mets les étapes dans un ordre logique et signale dans "avertissements" toute incohérence (ingrédient utilisé dans les étapes mais absent de la liste, quantité étrange, temps manquant…).
N'invente rien : n'ajoute aucun ingrédient ni aucune étape, ne change pas les quantités (sauf pour convertir une unité), garde le titre, le type et les notes.
${REGLES_FORMAT_IA}`;

// Code d'erreur à partir de la réponse HTTP de Gemini
function codeErreurGemini(statut, corps) {
  const etat = corps && corps.error ? String(corps.error.status || "") : "";
  const texte = corps && corps.error ? String(corps.error.message || "") : "";
  if (statut === 401 || statut === 403 || etat === "PERMISSION_DENIED" || etat === "UNAUTHENTICATED") return "cle";
  if (statut === 400 && /api[ _-]?key/i.test(texte)) return "cle";
  if (statut === 400 && etat === "FAILED_PRECONDITION") return "region";
  if (statut === 404) return "modele";
  if (statut === 429 || etat === "RESOURCE_EXHAUSTED") return "quota";
  if (statut >= 500) return "surcharge";
  return "requete";
}

// Un appel à Gemini, avec délai maximum et possibilité d'annuler.
// - chemin : « :generateContent » ou "" (simple vérification du modèle)
// - signalAnnuler : le bouton « Annuler » d'app.js
async function requeteGemini({ cle, modele, chemin = "", corps = null, signalAnnuler = null }) {
  const controle = new AbortController();
  let delaiDepasse = false;
  const minuteur = setTimeout(() => {
    delaiDepasse = true;
    controle.abort();
  }, DELAI_GEMINI);
  const annuler = () => controle.abort();
  if (signalAnnuler) {
    if (signalAnnuler.aborted) controle.abort();
    signalAnnuler.addEventListener("abort", annuler);
  }
  const raisonArret = () => (delaiDepasse ? "delai" : signalAnnuler && signalAnnuler.aborted ? "annule" : null);
  try {
    let reponse;
    try {
      reponse = await fetch(ADRESSE_GEMINI + encodeURIComponent(modele) + chemin, {
        method: corps ? "POST" : "GET",
        headers: corps
          ? { "Content-Type": "application/json", "x-goog-api-key": cle }
          : { "x-goog-api-key": cle },
        body: corps ? JSON.stringify(corps) : undefined,
        signal: controle.signal,
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
      });
    } catch {
      throw new ErreurIa(raisonArret() || "reseau");
    }
    let donnees = null;
    try {
      donnees = await reponse.json();
    } catch {
      if (raisonArret()) throw new ErreurIa(raisonArret());
      donnees = null;
    }
    if (!reponse.ok) throw new ErreurIa(codeErreurGemini(reponse.status, donnees));
    if (donnees === null) throw new ErreurIa("illisible");
    return donnees;
  } finally {
    clearTimeout(minuteur);
    if (signalAnnuler) signalAnnuler.removeEventListener("abort", annuler);
  }
}

// Vérifie une clé et un modèle (Réglages) : ne renvoie rien si tout va bien,
// sinon lance ErreurIa (« cle », « modele », « reseau »…)
async function verifierGemini(cle, modele) {
  await requeteGemini({ cle, modele });
}

// Envoie les morceaux (textes, photos) avec une consigne ; renvoie l'objet JSON
async function demanderFicheGemini(morceaux, consigne, signalAnnuler) {
  const cle = lireCleGemini();
  if (!cle) throw new ErreurIa("pas-de-cle");
  const modele = lireModeleGemini();
  // Modèles Gemini 3 : réflexion « faible », bien plus rapide et suffisante
  // pour recopier une recette (ce réglage n'existe pas sur les autres modèles)
  const reflexion = /^gemini-3/.test(modele) ? { thinkingConfig: { thinkingLevel: "low" } } : {};
  const donnees = await requeteGemini({
    cle,
    modele,
    chemin: ":generateContent",
    signalAnnuler,
    corps: {
      systemInstruction: { parts: [{ text: consigne }] },
      contents: [{ role: "user", parts: morceaux }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
        responseSchema: SCHEMA_FICHE_IA,
        ...reflexion,
      },
    },
  });
  const candidat = Array.isArray(donnees.candidates) ? donnees.candidates[0] : null;
  if (!candidat || !candidat.content || !Array.isArray(candidat.content.parts)) throw new ErreurIa("illisible");
  const texte = candidat.content.parts
    .filter((p) => typeof p.text === "string" && !p.thought)
    .map((p) => p.text)
    .join("")
    .trim()
    .replace(/^```(?:json)?\s*|\s*```$/g, ""); // au cas où le JSON serait entouré de ```
  const objet = lireJson(texte);
  if (!objet || typeof objet !== "object" || Array.isArray(objet)) throw new ErreurIa("illisible");
  return objet;
}

// Analyse : photos (fichiers JPEG déjà réduits) et texte collé, dans l'ordre d'ajout
async function analyserAvecGemini({ type, photos, texte, reseauSocial = false, video = "" }, signalAnnuler) {
  const morceaux = [{ text: `Catégorie choisie dans l'app : ${type}.` }];
  for (let i = 0; i < photos.length; i++) {
    const dataUrl = await fichierEnDataUrl(photos[i]);
    morceaux.push({ text: `Photo ${i + 1} :` });
    morceaux.push({ inlineData: { mimeType: "image/jpeg", data: dataUrl.slice(dataUrl.indexOf(",") + 1) } });
  }
  // Vidéo de la publication (v1.36) : si elle ne peut pas être lue, la fiche
  // est faite avec le texte seul et un avertissement le signale
  let videoPreparee = null;
  if (video) {
    videoPreparee = await preparerVideoGemini(video, signalAnnuler);
    if (videoPreparee) {
      morceaux.push({ text: "Vidéo de la publication (écoute ce qui est dit, lis le texte affiché, regarde les gestes et les quantités) :" });
      morceaux.push(videoPreparee.morceau);
    } else if (!texte && photos.length === 0) {
      throw new ErreurIa("video");
    }
  }
  if (texte) morceaux.push({ text: `Texte collé :\n${texte}` });
  const consigne = reseauSocial ? `${CONSIGNE_ANALYSE_IA}\n\n${CONSIGNE_RESEAU_SOCIAL_IA}` : CONSIGNE_ANALYSE_IA;
  let brut;
  try {
    brut = await demanderFicheGemini(morceaux, consigne, signalAnnuler);
  } finally {
    if (videoPreparee && videoPreparee.nom) effacerFichierGemini(videoPreparee.nom);
  }
  const fiche = nettoyerFicheIa(brut, type);
  if (!fiche) throw new ErreurIa("illisible");
  if (video && !videoPreparee) fiche.avertissements.unshift("La vidéo n'a pas pu être lue : la fiche vient du texte seul.");
  return fiche;
}

// Télécharge la vidéo (Instagram et Facebook l'autorisent depuis une page
// web) et la prépare pour Gemini : envoi direct si elle est légère, sinon
// dépôt dans le service de fichiers de Gemini. Renvoie { morceau, nom }
// (nom : fichier déposé à effacer après), ou null si elle est illisible.
async function preparerVideoGemini(adresse, signalAnnuler) {
  const cle = lireCleGemini();
  try {
    const reponse = await fetch(adresse, { signal: signalAnnuler, credentials: "omit", cache: "no-store" });
    if (!reponse.ok) return null;
    const video = await reponse.blob();
    if (video.size === 0 || video.size > VIDEO_MAX) return null;
    const type = video.type && video.type.startsWith("video/") ? video.type : "video/mp4";
    if (video.size <= VIDEO_MAX_DIRECT) {
      const dataUrl = await fichierEnDataUrl(video);
      return { morceau: { inlineData: { mimeType: type, data: dataUrl.slice(dataUrl.indexOf(",") + 1) } }, nom: null };
    }
    // 1. On annonce le fichier, Google répond avec une adresse de dépôt
    const debut = await fetch(ADRESSE_DEPOT_GEMINI, {
      method: "POST",
      signal: signalAnnuler,
      headers: {
        "x-goog-api-key": cle,
        "X-Goog-Upload-Protocol": "resumable",
        "X-Goog-Upload-Command": "start",
        "X-Goog-Upload-Header-Content-Length": String(video.size),
        "X-Goog-Upload-Header-Content-Type": type,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ file: { display_name: "recette" } }),
    });
    const adresseDepot = debut.headers.get("X-Goog-Upload-URL");
    if (!debut.ok || !adresseDepot) return null;
    // 2. On envoie la vidéo
    const envoi = await fetch(adresseDepot, {
      method: "POST",
      signal: signalAnnuler,
      headers: { "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize" },
      body: video,
    });
    const fichier = envoi.ok ? (await envoi.json()).file : null;
    if (!fichier || !fichier.name || !fichier.uri) return null;
    // 3. On attend que Google l'ait préparée (une minute au plus)
    let etat = fichier.state;
    const limite = Date.now() + 60000;
    while (etat === "PROCESSING" && Date.now() < limite) {
      await new Promise((fin) => setTimeout(fin, 2000));
      const suivi = await fetch(ADRESSE_FICHIERS_GEMINI + fichier.name, { headers: { "x-goog-api-key": cle }, signal: signalAnnuler });
      etat = suivi.ok ? (await suivi.json()).state : "FAILED";
    }
    if (etat !== "ACTIVE") {
      effacerFichierGemini(fichier.name);
      return null;
    }
    return { morceau: { fileData: { mimeType: type, fileUri: fichier.uri } }, nom: fichier.name };
  } catch {
    if (signalAnnuler && signalAnnuler.aborted) throw new ErreurIa("annule");
    return null;
  }
}

// Efface une vidéo déposée chez Google (sinon effacée d'office après 48 h)
function effacerFichierGemini(nom) {
  fetch(ADRESSE_FICHIERS_GEMINI + nom, { method: "DELETE", headers: { "x-goog-api-key": lireCleGemini() } }).catch(() => {});
}

// Revérification : la fiche telle qu'elle est dans le brouillon (texte seulement)
async function reverifierAvecGemini(fiche, signalAnnuler) {
  const morceaux = [{ text: `Fiche à revérifier :\n${JSON.stringify(fiche)}` }];
  const brut = await demanderFicheGemini(morceaux, CONSIGNE_REVERIFICATION_IA, signalAnnuler);
  const propre = nettoyerFicheIa(brut, fiche.type);
  if (!propre) throw new ErreurIa("illisible");
  return propre;
}

// --- 4. Vérifier et nettoyer la réponse -----------------------------
// Ne garde que des champs connus, de la bonne forme, dans les limites de
// l'app. Renvoie null si rien d'utile n'a été trouvé.
// Résultat : { type, titre, portions, tempsPreparation, tempsCuisson,
//   verre, methode, alcoolBase, ingredients: [{ ligne, detail }],
//   etapes: [textes], notes, avertissements: [textes], manquants: [textes] }
function nettoyerFicheIa(brut, typeDemande) {
  if (typeof brut !== "object" || brut === null || Array.isArray(brut)) return null;
  const texte = (valeur, max) => (typeof valeur === "string" || typeof valeur === "number" ? texteSimple(String(valeur)).slice(0, max) : "");
  const entier = (valeur, max) => {
    const nombre = Math.round(typeof valeur === "string" ? Number(valeur) : valeur);
    return Number.isFinite(nombre) && nombre >= 1 && nombre <= max ? nombre : undefined;
  };
  const liste = (valeur) => (Array.isArray(valeur) ? valeur : []);

  const ingredients = liste(brut.ingredients).slice(0, LIMITES_FICHE.ingredients).map((ing) => {
    if (typeof ing === "string") {
      const ligne = texte(ing, LIMITES_FICHE.longueurIngredient);
      return ligne ? { ligne, detail: null } : null;
    }
    if (typeof ing !== "object" || ing === null) return null;
    const q = typeof ing.quantite === "string" ? Number(ing.quantite.replace(",", ".")) : ing.quantite;
    const u = texte(ing.unite, LIMITES_FICHE.longueurUnite);
    const n = texte(ing.nom, LIMITES_FICHE.longueurIngredient);
    const detail = typeof q === "number" && Number.isFinite(q) && q > 0 && q <= LIMITES_FICHE.quantiteMax
      ? { q: Math.round(q * 1000) / 1000, u, n }
      : null;
    // Sans dose ni unité, « d'une poignée de persil » → « une poignée de persil »
    const nomSeul = !detail && !u ? n.replace(/^(?:de\s+|d['’]\s*)/i, "") : n;
    const ligne = (detail ? ligneDepuisDetail(detail) : [u, nomSeul].filter(Boolean).join(" "))
      .slice(0, LIMITES_FICHE.longueurIngredient);
    if (!ligne) return null;
    // Une ligne coupée ne correspond plus à son détail : on oublie le détail
    return { ligne, detail: detail && ligne === ligneDepuisDetail(detail) ? detail : null };
  }).filter(Boolean);

  // Étapes : « # Titre » reste un titre de partie ; les autres perdent leur
  // numéro éventuel (la liste est déjà numérotée)
  const etapes = liste(brut.etapes).map((etape) => {
    const brute = texte(etape, LIMITES_FICHE.longueurEtape);
    if (brute.startsWith("#")) {
      const titre = brute.replace(/^#+\s*/, "");
      return titre ? `# ${titre}` : "";
    }
    return nettoyerEtape(brute);
  }).filter(Boolean).slice(0, LIMITES_FICHE.etapes)
    // Un titre de partie sans aucune étape dessous (avant le titre suivant
    // ou la fin) est retiré : « # Farce » seul n'apporte rien (v1.35)
    .filter((etape, i, liste) => !etape.startsWith("# ") || (i + 1 < liste.length && !liste[i + 1].startsWith("# ")));

  const fiche = {
    type: brut.type === "recette" || brut.type === "cocktail" ? brut.type : typeDemande,
    titre: texte(brut.titre, LIMITES_FICHE.longueurTitre),
    portions: entier(brut.portions, LIMITES_FICHE.portionsMax),
    tempsPreparation: entier(brut.tempsPreparation, LIMITES_FICHE.minutesMax),
    tempsCuisson: entier(brut.tempsCuisson, LIMITES_FICHE.minutesMax),
    verre: texte(brut.verre, LIMITES_FICHE.champCourt),
    methode: texte(brut.methode, LIMITES_FICHE.champCourt),
    alcoolBase: texte(brut.alcoolBase, LIMITES_FICHE.champCourt),
    ingredients,
    etapes,
    notes: texte(brut.notes, LIMITES_IA.longueurNotes),
    avertissements: liste(brut.avertissements)
      .map((a) => texte(a, LIMITES_IA.longueurAvertissement))
      .filter(Boolean)
      .slice(0, LIMITES_IA.avertissements),
    manquants: liste(brut.manquants)
      .map((a) => texte(a, LIMITES_IA.longueurAvertissement))
      .filter(Boolean)
      .slice(0, LIMITES_IA.avertissements),
  };
  if (!fiche.titre && fiche.ingredients.length === 0 && fiche.etapes.length === 0) return null;
  return fiche;
}
