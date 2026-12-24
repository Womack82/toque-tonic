// ============================================================
// courses.js : la liste de courses de Foody (v1.2)
// - « Ajouter à ma liste » sur une recette : ses ingrédients, avec les
//   doses du nombre de personnes choisi, s'ajoutent à la liste ;
// - les mêmes ingrédients s'additionnent (200 g + 100 g de farine =
//   300 g), seulement si l'unité est compatible (g et kg, ml / cl / l,
//   c. à soupe, c. à café…) ; sinon ils restent sur des lignes à part ;
// - onglet « Courses » : lignes à cocher, « M'envoyer la liste » (menu de
//   partage de l'iPhone → Messages), « Vider la liste ».
// Chargé après app.js (utilise elements, separerIngredient, pluriel…).
// Tout le texte passe par textContent : aucun HTML n'est injecté.
// ============================================================

const CLE_COURSES = "foody-courses";
const LONGUEUR_MAX_COURSE = 300;
const COURSES_MAX = 500;

// Une ligne : { cle, q (nombre ou null), u (unité, ou ""), nom, coche, recettes: [titres] }
function lireCourses() {
  try {
    const liste = JSON.parse(localStorage.getItem(CLE_COURSES));
    return Array.isArray(liste) ? liste.filter(courseValide) : [];
  } catch {
    return [];
  }
}

function ecrireCourses(liste) {
  localStorage.setItem(CLE_COURSES, JSON.stringify(liste));
}

function courseValide(c) {
  return typeof c === "object" && c !== null &&
    typeof c.cle === "string" && typeof c.nom === "string" && c.nom.length <= LONGUEUR_MAX_COURSE &&
    (c.q === null || (typeof c.q === "number" && Number.isFinite(c.q) && c.q > 0)) &&
    typeof c.u === "string" && c.u.length <= 40 &&
    Array.isArray(c.recettes) && c.recettes.every((r) => typeof r === "string");
}

// Sauvegarde (export / import) : la liste vérifiée, ou null si absente
function verifierCoursesFichier(valeur) {
  if (!Array.isArray(valeur)) return null;
  return valeur.filter(courseValide).slice(0, COURSES_MAX).map((c) => ({
    cle: c.cle.slice(0, LONGUEUR_MAX_COURSE),
    q: c.q,
    u: c.u,
    nom: c.nom,
    coche: c.coche === true,
    recettes: c.recettes.slice(0, 20).map((r) => r.slice(0, 200)),
  }));
}

// --- Unités : celles qu'on sait additionner ---
// Masses en grammes, volumes en millilitres, cuillères et pincées regroupées
const UNITES_COURSES = [
  { motif: /^mg$/i, base: "g", facteur: 0.001 },
  { motif: /^g$/i, base: "g", facteur: 1 },
  { motif: /^kg$/i, base: "g", facteur: 1000 },
  { motif: /^ml$/i, base: "ml", facteur: 1 },
  { motif: /^cl$/i, base: "ml", facteur: 10 },
  { motif: /^dl$/i, base: "ml", facteur: 100 },
  { motif: /^l$/i, base: "ml", facteur: 1000 },
  { motif: /^(c\.\s?à\s?(s|soupe)\.?|cs|càs|cuill(è|e)res?\s+à\s+soupe)$/i, base: "c. à soupe", facteur: 1 },
  { motif: /^(c\.\s?à\s?(c|café)\.?|cc|càc|cuill(è|e)res?\s+à\s+café)$/i, base: "c. à café", facteur: 1 },
  { motif: /^pincées?$/i, base: "pincée", facteur: 1 },
];

function uniteDeBase(unite) {
  let u = unite.trim();
  if (!/^c\.\s?à/i.test(u)) u = u.replace(/\.$/, ""); // « g. » → « g »
  for (const regle of UNITES_COURSES) {
    if (regle.motif.test(u)) return { base: regle.base, facteur: regle.facteur };
  }
  return { base: u.toLowerCase(), facteur: 1 };
}

// Clé de regroupement du nom : sans accents ni majuscules, sans « s »
// final à chaque mot (« œufs » et « œuf » vont ensemble)
function cleNom(nom) {
  return simplifier(nom).replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean)
    .map((mot) => (mot.length > 3 ? mot.replace(/[sx]$/, "") : mot)).join(" ");
}

// « 1 ½ c. à soupe » → { q: 1.5, u: "c. à soupe" } ; null si illisible
function lireQuantiteCourse(quantite) {
  const m = /^([\d\s.,½¼¾⅓⅔⅛⅜⅝⅞/⁄]+?)\s*([^\d\s.,½¼¾⅓⅔⅛⅜⅝⅞/⁄].*)?$/.exec(String(quantite).trim());
  if (!m) return null;
  const q = lireNombre(m[1]);
  if (!Number.isFinite(q) || q <= 0) return null;
  return { q, u: (m[2] || "").trim() };
}

// Quantité affichée : grammes et millilitres repassent en kg et l au-delà de 1000
function texteQuantiteCourse(c) {
  if (c.q === null) return "";
  if (c.u === "g" && c.q >= 1000) return `${formaterNombre(c.q / 1000, false, ",")} kg`;
  if (c.u === "ml" && c.q >= 1000) return `${formaterNombre(c.q / 1000, false, ",")} l`;
  const metrique = c.u === "g" || c.u === "ml";
  const nombre = formaterNombre(c.q, !metrique, ",");
  if (!nombre) return "";
  const unite = c.u === "pincée" && c.q > 1 ? "pincées" : c.u;
  return [nombre, unite].filter(Boolean).join(" ");
}

// La ligne complète, comme sur la fiche : « 300 g de farine »
function texteCourse(c) {
  const quantite = texteQuantiteCourse(c);
  return quantite ? quantite + liaisonIngredient(quantite, c.nom) + c.nom : c.nom;
}

// Ajoute les ingrédients d'une recette pour « facteur » fois ses portions.
// Renvoie le nombre de lignes ajoutées ou complétées.
function ajouterRecetteAuxCourses(el, facteur) {
  const liste = lireCourses();
  const detail = el.ingredientsDetail || [];
  let compte = 0;
  (el.ingredients || []).forEach((ligne, i) => {
    if (typeof ligne !== "string" || ligne.trim() === "" || ligne.startsWith("# ")) return;
    const separe = separerIngredient(ligne, detail[i], facteur);
    const lue = separe.quantite ? lireQuantiteCourse(separe.quantite) : null;
    let nouvelle;
    if (lue) {
      const { base, facteur: versBase } = uniteDeBase(lue.u);
      nouvelle = { q: lue.q * versBase, u: base, nom: separe.nom.trim() };
      nouvelle.cle = `${base}|${cleNom(nouvelle.nom)}`;
    } else {
      // Sans dose lisible (« une poignée de persil », « 2 à 3 gousses ») :
      // la ligne telle quelle, jamais additionnée
      const texte = (separe.quantite ? `${separe.quantite} ${separe.nom}` : ligne).trim();
      nouvelle = { q: null, u: "", nom: texte.slice(0, LONGUEUR_MAX_COURSE), cle: `|${cleNom(texte)}` };
    }
    if (!nouvelle.nom) return;
    const existante = liste.find((c) => c.cle === nouvelle.cle);
    if (existante) {
      if (existante.q !== null && nouvelle.q !== null) existante.q += nouvelle.q;
      existante.coche = false; // il en faut de nouveau
      if (!existante.recettes.includes(el.titre)) existante.recettes.push(el.titre);
    } else if (liste.length < COURSES_MAX) {
      liste.push({ ...nouvelle, coche: false, recettes: [el.titre] });
    } else {
      return;
    }
    compte++;
  });
  ecrireCourses(liste);
  return compte;
}

// --- Bouton de la fiche ---
const ficheAjouterCourses = document.getElementById("fiche-ajouter-courses");
const ficheMessageCourses = document.getElementById("fiche-message-courses");

// Appelé par app.js à l'ouverture d'une fiche : on efface le message précédent
function oublierMessageCourses() {
  ficheMessageCourses.hidden = true;
}

ficheAjouterCourses.addEventListener("click", () => {
  const el = elements.find((e) => e.id === idFiche);
  if (!el) return;
  const personnes = personnesFiche ?? portionsAuDepart(el);
  let compte;
  try {
    compte = ajouterRecetteAuxCourses(el, personnes / portionsDeBase(el));
  } catch {
    afficherMessage("Impossible d'enregistrer la liste de courses (mémoire pleine ?).", false, ficheMessageCourses);
    return;
  }
  afficherMessage(compte
    ? `${pluriel(compte, "ingrédient")} ajouté${compte > 1 ? "s" : ""} à ta liste, pour ${pluriel(personnes, "personne")}.`
    : "Aucun ingrédient à ajouter.", compte > 0, ficheMessageCourses);
  afficherCourses();
});

// --- Page « Courses » ---
const pageCourses = document.getElementById("page-courses");
const listeCourses = document.getElementById("liste-courses");
const compteCourses = document.getElementById("compte-courses");
const coursesVide = document.getElementById("courses-vide");
const coursesActions = document.getElementById("courses-actions");
const coursesMessage = document.getElementById("courses-message");

function afficherCourses() {
  const liste = lireCourses();
  const restantes = liste.filter((c) => !c.coche).length;
  compteCourses.textContent = liste.length === 0 ? "" :
    restantes === 0 ? "Tout est dans le panier." : `${pluriel(restantes, "article")} à acheter`;
  coursesVide.hidden = liste.length > 0;
  coursesActions.hidden = liste.length === 0;
  listeCourses.replaceChildren(...liste.map((c, rang) => {
    const li = document.createElement("li");
    li.className = "course" + (c.coche ? " cochee" : "");
    const etiquette = document.createElement("label");
    etiquette.className = "course-ligne";
    const caseCocher = document.createElement("input");
    caseCocher.type = "checkbox";
    caseCocher.checked = c.coche;
    caseCocher.addEventListener("change", () => {
      const courses = lireCourses();
      if (!courses[rang]) return;
      courses[rang].coche = caseCocher.checked;
      ecrireCourses(courses);
      afficherCourses();
    });
    const textes = document.createElement("span");
    textes.className = "course-textes";
    const ligne = document.createElement("span");
    ligne.className = "course-texte";
    const quantite = texteQuantiteCourse(c);
    if (quantite) {
      const dose = document.createElement("span");
      dose.className = "t-quantite ingredient-dose";
      dose.textContent = quantite;
      ligne.append(dose, liaisonIngredient(quantite, c.nom) + c.nom);
    } else {
      ligne.textContent = c.nom;
    }
    const recettes = document.createElement("span");
    recettes.className = "course-recettes";
    recettes.textContent = c.recettes.join(" · ");
    textes.append(ligne, recettes);
    etiquette.append(caseCocher, textes);
    li.append(etiquette);
    return li;
  }));
}

// « M'envoyer la liste » : ce qui reste à acheter, en texte, par le menu
// de partage (Messages sur iPhone) ; sinon un texto, sinon le presse-papiers
document.getElementById("courses-envoyer").addEventListener("click", async () => {
  coursesMessage.hidden = true;
  const restantes = lireCourses().filter((c) => !c.coche);
  if (restantes.length === 0) {
    afficherMessage("Tout est coché : il n'y a plus rien à acheter.", false, coursesMessage);
    return;
  }
  const texte = ["Liste de courses :", ...restantes.map((c) => `- ${texteCourse(c)}`)].join("\n");
  if (navigator.share) {
    try {
      await navigator.share({ text: texte });
      return;
    } catch (erreur) {
      if (erreur && erreur.name === "AbortError") return; // menu fermé sans envoyer
    }
  }
  const ecranTactile = window.matchMedia("(pointer: coarse)").matches;
  if (ecranTactile) {
    window.location.href = `sms:&body=${encodeURIComponent(texte)}`;
    return;
  }
  try {
    await navigator.clipboard.writeText(texte);
    afficherMessage("Liste copiée : colle-la dans un message.", true, coursesMessage);
  } catch {
    afficherMessage("Impossible d'envoyer la liste depuis cet appareil.", false, coursesMessage);
  }
});

document.getElementById("courses-vider").addEventListener("click", () => {
  coursesMessage.hidden = true;
  if (lireCourses().length === 0) return;
  if (!window.confirm("Vider toute la liste de courses ?")) return;
  try {
    ecrireCourses([]);
  } catch {
    // rien à faire : la liste reste affichée telle quelle
  }
  afficherCourses();
  afficherMessage("Liste vidée.", true, coursesMessage);
});

afficherCourses();
