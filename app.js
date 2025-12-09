// Dashboard Missions – Synthèse Liciel (version PRO + conclusions Z + DPE)
// ------------------------------------------------------------------
// - Scan de dossiers LICIEL via File System Access API
// - Lecture des XML Table_General_Bien / Table_Z_Conclusions
// - Filtres avancés (DO, proprio, opérateur, mission, conclusion, DPE)
// - Fiche mission détaillée (photo, DPE, synthèse par diagnostic)
// - Export CSV numéros + JSON complet réutilisable
// ------------------------------------------------------------------

let rootDirHandle = null;
let allMissions = [];
let filteredMissions = [];
let isScanning = false;
let currentFicheMission = null;

// Types de missions indexés sur LiColonne_Mission_Missions_programmees
const MISSION_TYPES = [
  "Amiante (DTA)",                 // 00
  "Amiante (Vente)",               // 01
  "Amiante (Travaux)",             // 02
  "Amiante (Démolition)",          // 03
  "Diagnostic Termites",           // 04
  "Diagnostic Parasites",          // 05
  "Métrage (Carrez)",              // 06
  "CREP",                          // 07
  "Assainissement",                // 08
  "Piscine",                       // 09
  "Gaz",                           // 10
  "Électricité",                   // 11
  "Diagnostic Technique Global (DTG)", // 12
  "DPE",                           // 13
  "Prêt à taux zéro",              // 14
  "ERP / ESRIS",                   // 15
  "État d’Habitabilité",           // 16
  "État des lieux",                // 17
  "Plomb dans l’eau",              // 18
  "Ascenseur",                     // 19
  "Radon",                         // 20
  "Diagnostic Incendie",           // 21
  "Accessibilité Handicapé",       // 22
  "Mesurage (Boutin)",             // 23
  "Amiante (DAPP)",                // 24
  "DRIPP",                         // 25
  "Performance Numérique",         // 26
  "Infiltrométrie",                // 27
  "Amiante (Avant Travaux)",       // 28
  "Gestion Déchets / PEMD",        // 29
  "Plomb (Après Travaux)",         // 30
  "Amiante (Contrôle périodique)", // 31
  "Empoussièrement",               // 32
  "Module Interne",                // 33
  "Home Inspection",               // 34
  "Home Inspection 4PT",           // 35
  "Wind Mitigation",               // 36
  "Plomb (Avant Travaux)",         // 37
  "Amiante (HAP)",                 // 38
  "[Non utilisé]",                 // 39
  "DPEG"                           // 40
];

// Mapping des conclusions depuis Table_Z_Conclusions.xml
const CONCLUSION_FIELDS = [
  { tag: "LiColonne_Variable_resume_conclusion_amiante",       label: "Amiante" },
  { tag: "LiColonne_Variable_resume_conclusion_termites",      label: "Termites" },
  { tag: "LiColonne_Variable_resume_conclusion_autres_parasites", label: "Autres parasites" },
  { tag: "LiColonne_Variable_resume_conclusion_carrez",        label: "Métrage / Carrez" },
  { tag: "LiColonne_Variable_resume_conclusion_crep",          label: "CREP" },
  { tag: "LiColonne_Variable_resume_conclusion_dpe",           label: "DPE" },
  { tag: "LiColonne_Variable_resume_conclusion_gaz",           label: "Gaz" },
  { tag: "LiColonne_Variable_resume_conclusion_elec",          label: "Électricité" },
  { tag: "LiColonne_Variable_resume_conclusion_ernt",          label: "ERP / ESRIS" },
  { tag: "LiColonne_Variable_resume_conclusion_Assainissement",label: "Assainissement" },
  { tag: "LiColonne_Variable_resume_conclusion_PTZ",           label: "Prêt à taux zéro" },
  { tag: "LiColonne_Variable_resume_conclusion_Piscine",       label: "Piscine" },
  { tag: "LiColonne_Variable_resume_conclusion_SRU",           label: "SRU / Loi SRU" },
  { tag: "LiColonne_Variable_resume_conclusion_RADON",         label: "Radon" },
  { tag: "LiColonne_Variable_resume_conclusion_Ascenseur",     label: "Ascenseur" },
  { tag: "LiColonne_Variable_resume_conclusion_Robien",        label: "Robien / Fiscalité" },
  { tag: "LiColonne_Variable_resume_conclusion_EDL",           label: "État des lieux" },
  { tag: "LiColonne_Variable_resume_conclusion_Incendie",      label: "Incendie" },
  { tag: "LiColonne_Variable_resume_conclusion_Handicape",     label: "Accessibilité Handicapé" },
  { tag: "LiColonne_Variable_resume_conclusion_Infiltrometrie",label: "Infiltrométrie" },
  { tag: "LiColonne_Variable_resume_conclusion_Pb_eau",        label: "Plomb dans l'eau" }
];

// Helpers DOM
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

// Petit debounce pour filtrage temps réel
function debounce(fn, delay = 150) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

document.addEventListener("DOMContentLoaded", () => {
  initUI();
});

function initUI() {
  const btnPickRoot = $("#btnPickRoot");
  const btnScan = $("#btnScan");
  const scanModeRadios = $$("input[name='scanMode']");

  const prefixBlock = $("#prefixBlock");
  const listBlock = $("#listBlock");

  const btnApplyFilters = $("#btnApplyFilters");
  const btnResetFilters = $("#btnResetFilters");

  const btnExportCSV = $("#btnExportCSV");
  const btnCopyClipboard = $("#btnCopyClipboard");
  const btnExportJSON = $("#btnExportJSON");
  const btnImportJSON = $("#btnImportJSON");
  const jsonFileInput = $("#jsonFileInput");

  const btnClosePhoto = $("#btnClosePhoto");

  const btnCloseFiche = $("#btnCloseFiche");
  const btnExportFiche = $("#btnExportFiche");

  const hasFsAccess = Boolean(window.showDirectoryPicker) && window.isSecureContext;

  if (!hasFsAccess) {
    alert(
      "⚠️ Votre navigateur ou le contexte n'autorise pas la File System Access API. Ouvrez la page via https:// ou http://localhost dans un navigateur compatible."
    );
    btnPickRoot.disabled = true;
    $("#rootInfo").textContent = "La sélection de dossiers nécessite un contexte sécurisé (HTTPS ou localhost).";
  }

  // Gestion changement de mode de scan
  scanModeRadios.forEach((radio) => {
    radio.addEventListener("change", () => {
      const mode = getScanMode();
      prefixBlock.classList.toggle("hidden", mode !== "prefix");
      listBlock.classList.toggle("hidden", mode !== "list");
    });
  });

  btnPickRoot.addEventListener("click", onPickRoot);
  btnScan.addEventListener("click", onScan);

  // Filtres : bouton + auto-apply
  const debouncedApply = debounce(applyFilters, 200);
  btnApplyFilters.addEventListener("click", applyFilters);
  btnResetFilters.addEventListener("click", resetFilters);

  ["#filterDO", "#filterProp", "#filterOp", "#filterType"].forEach((sel) => {
    const el = $(sel);
    el.addEventListener("change", debouncedApply);
  });
  $("#filterConclusion").addEventListener("input", debouncedApply);
  $("#filterConclusion").addEventListener("keyup", (e) => {
    if (e.key === "Enter") applyFilters();
  });

  // Filtres DPE
  ["#filterDpeClass", "#filterDpeCO2Class"].forEach((sel) => {
    const el = $(sel);
    el.addEventListener("change", debouncedApply);
  });
  ["#filterDpeConsoMin", "#filterDpeConsoMax", "#filterDpeCO2Min", "#filterDpeCO2Max"].forEach((sel) => {
    const el = $(sel);
    el.addEventListener("input", debouncedApply);
  });

  // Export / JSON
  btnExportCSV.addEventListener("click", exportFilteredAsCSV);
  btnCopyClipboard.addEventListener("click", copyFilteredToClipboard);
  btnExportJSON.addEventListener("click", exportAllAsJSON);
  btnImportJSON.addEventListener("click", () => jsonFileInput.click());
  jsonFileInput.addEventListener("change", onImportJSON);

  // Modale fiche
  btnCloseFiche.addEventListener("click", closeFicheModal);
  $("#ficheOverlay").addEventListener("click", (e) => {
    if (e.target.id === "ficheOverlay") closeFicheModal();
  });
  btnExportFiche.addEventListener("click", exportCurrentFicheAsJSON);

  // Modale photo plein écran
  btnClosePhoto.addEventListener("click", closePhotoModal);
  $("#photoOverlay").addEventListener("click", (e) => {
    if (e.target.id === "photoOverlay") closePhotoModal();
  });

  updateProgress(0, 0, "En attente…");
  updateStats();
  updateExportButtonsState();
}

function getScanMode() {
  const selected = document.querySelector("input[name='scanMode']:checked");
  return selected ? selected.value : "all";
}

async function onPickRoot() {
  if (!window.showDirectoryPicker || !window.isSecureContext) {
    alert(
      "Sélection impossible : activez le mode sécurisé (HTTPS/localhost) et utilisez un navigateur compatible File System Access API."
    );
    return;
  }

  try {
    rootDirHandle = await window.showDirectoryPicker();
    $("#rootInfo").textContent = "Dossier racine : " + rootDirHandle.name;
    $("#btnScan").disabled = false;
  } catch (err) {
    console.warn("Sélection de dossier annulée :", err);
  }
}

async function onScan() {
  if (!rootDirHandle) {
    alert("Veuillez d'abord choisir un dossier racine.");
    return;
  }
  if (isScanning) return;

  const mode = getScanMode();
  const prefix = $("#inputPrefix").value.trim();
  const listText = $("#inputDossierList").value.trim();

  let listItems = [];
  if (listText) {
    listItems = listText
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter((s) => !!s);
  }

  if (mode === "prefix" && !prefix) {
    alert("Veuillez saisir un préfixe de dossier.");
    return;
  }
  if (mode === "list" && listItems.length === 0) {
    alert("Veuillez coller au moins un numéro de dossier.");
    return;
  }

  // Reset data
  allMissions = [];
  filteredMissions = [];
  renderTable();
  updateStats();
  updateExportButtonsState();

  setScanningState(true);
  $("#progressText").textContent = "Scan des sous-dossiers en cours…";
  updateProgress(0, 0, "Préparation du scan…");

  try {
    const allEntries = [];
    for await (const [name, handle] of rootDirHandle.entries()) {
      if (handle.kind === "directory") {
        allEntries.push({ name, handle });
      }
    }

    const candidates = allEntries.filter(({ name }) => {
      if (mode === "all") return true;
      if (mode === "prefix") {
        return name.startsWith(prefix);
      }
      if (mode === "list") {
        return listItems.some((item) => name.startsWith(item));
      }
      return true;
    });

    if (candidates.length === 0) {
      alert("Aucun dossier ne correspond aux critères.");
      updateProgress(0, 0, "Aucun dossier trouvé.");
      return;
    }

    if (candidates.length > 100) {
      const proceed = confirm(
        `Vous allez scanner ${candidates.length} dossiers. Voulez-vous continuer ?`
      );
      if (!proceed) {
        updateProgress(0, 0, "Scan annulé par l'utilisateur.");
        return;
      }
    }

    let processed = 0;
    const total = candidates.length;

    for (const { name, handle } of candidates) {
      try {
        const mission = await processMissionFolder(handle, name);
        if (mission) {
          allMissions.push(mission);
        }
      } catch (err) {
        console.error("Erreur lors du traitement du dossier", name, err);
      }
      processed++;
      updateProgress(processed, total, `Scan : ${processed} / ${total} dossiers…`);
    }

    filteredMissions = [...allMissions];
    populateFilterOptions();
    renderTable();
    updateStats();
    updateExportButtonsState();
    updateProgress(total, total, `Scan terminé : ${allMissions.length} missions valides.`);

    if (allMissions.length > 0) {
      $("#filtersSection").classList.remove("hidden-block");
    }
  } catch (err) {
    console.error("Erreur globale de scan :", err);
    alert("Erreur lors du scan des dossiers. Voir la console pour le détail.");
    updateProgress(0, 0, "Erreur lors du scan.");
  } finally {
    setScanningState(false);
  }
}

function setScanningState(scanning) {
  isScanning = scanning;
  $("#btnScan").disabled = scanning || !rootDirHandle;
  $("#btnPickRoot").disabled = scanning;
}

// --------------------------------------------------------
// Lecture générique d'un XML avec gestion d'encodage
// --------------------------------------------------------
async function readXmlFile(dirHandle, fileName) {
  try {
    const fileHandle = await dirHandle.getFileHandle(fileName);
    const file = await fileHandle.getFile();
    const buffer = await file.arrayBuffer();

    // Tentative UTF-8 par défaut
    let textUtf8 = new TextDecoder("utf-8", { fatal: false }).decode(buffer);
    let text = textUtf8;

    // Encodage déclaré ?
    const m = textUtf8.match(/encoding="([^"]+)"/i);
    const declared = m && m[1] ? m[1].toLowerCase() : null;

    if (declared && declared !== "utf-8" && declared !== "utf8") {
      try {
        text = new TextDecoder(declared).decode(buffer);
      } catch (e) {
        // Fallback classique LICIEL
        try {
          text = new TextDecoder("windows-1252").decode(buffer);
        } catch (e2) {
          // On garde UTF-8
        }
      }
    } else {
      // Heuristique : si beaucoup de �, on tente windows-1252
      const badUtf8 = (textUtf8.match(/�/g) || []).length;
      if (badUtf8 >= 3) {
        try {
          const text1252 = new TextDecoder("windows-1252").decode(buffer);
          const bad1252 = (text1252.match(/�/g) || []).length;
          if (bad1252 < badUtf8) {
            text = text1252;
          }
        } catch (e) {
          // On garde UTF-8
        }
      }
    }

    const parser = new DOMParser();
    const doc = parser.parseFromString(text, "application/xml");
    if (doc.querySelector("parsererror")) {
      console.error("Erreur de parsing XML pour", fileName);
      return null;
    }
    return doc;
  } catch (err) {
    console.warn("Impossible de lire le fichier XML", fileName, err);
    return null;
  }
}

function getXmlValue(xmlDoc, tagName) {
  if (!xmlDoc) return "";
  const el = xmlDoc.querySelector(tagName);
  return el ? (el.textContent || "").trim() : "";
}

function decodeMissions(bits) {
  if (!bits) return [];
  const result = [];
  for (let i = 0; i < bits.length && i < MISSION_TYPES.length; i++) {
    if (bits[i] === "1") {
      result.push(MISSION_TYPES[i]);
    }
  }
  return result;
}

// --------------------------------------------------------
// Utilitaires fichiers images
// --------------------------------------------------------
async function getFileFromRelativePath(rootHandle, relPath) {
  const parts = relPath.split("/").filter((p) => !!p && p !== ".");

  let current = rootHandle;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const isLast = i === parts.length - 1;

    if (isLast) {
      const fileHandle = await current.getFileHandle(part);
      return fileHandle.getFile();
    } else {
      current = await current.getDirectoryHandle(part);
    }
  }
  throw new Error("Chemin vide");
}

async function getImageUrlIfExists(rootHandle, relPath) {
  try {
    const file = await getFileFromRelativePath(rootHandle, relPath);
    return URL.createObjectURL(file);
  } catch (err) {
    return null;
  }
}

// --------------------------------------------------------
// Extraction DPE à partir de la conclusion DPE
// --------------------------------------------------------
function parseDpeFromText(dpeText) {
  if (!dpeText) return null;
  const txt = dpeText.replace(/\r/g, "").trim();
  if (!txt) return null;

  const lines = txt.split("\n").map((l) => l.trim()).filter(Boolean);

  let conso = null;
  let classEnergy = null;
  let co2 = null;
  let classCO2 = null;
  let ademeId = null;

  // Ligne conso
  const lineConso = lines.find((l) =>
    /consommation\s+conventionnelle/i.test(l)
  );
  if (lineConso) {
    const mVal = lineConso.match(/:\s*([\d.,]+)/);
    if (mVal) {
      conso = parseFloat(mVal[1].replace(",", "."));
    }
    const mClass = lineConso.match(/Classe\s*([A-G])/i);
    if (mClass) {
      classEnergy = mClass[1].toUpperCase();
    }
  }

  // Ligne CO2
  const lineCO2 = lines.find((l) =>
    /(missions|émissions|emissions)/i.test(l)
  );
  if (lineCO2) {
    const mVal = lineCO2.match(/:\s*([\d.,]+)/);
    if (mVal) {
      co2 = parseFloat(mVal[1].replace(",", "."));
    }
    const mClass = lineCO2.match(/Classe\s*([A-G])/i);
    if (mClass) {
      classCO2 = mClass[1].toUpperCase();
    }
  }

  // N ADEME
  const lineAdeme = lines.find((l) => /N\s*ADEME/i.test(l));
  if (lineAdeme) {
    const mA = lineAdeme.match(/N\s*ADEME\s*:\s*([A-Z0-9]+)/i);
    if (mA) {
      ademeId = mA[1].trim();
    }
  }

  if (!conso && !classEnergy && !co2 && !classCO2 && !ademeId) {
    return null;
  }

  return {
    conso,
    classEnergy,
    co2,
    classCO2,
    ademeId
  };
}

// --------------------------------------------------------
// Traitement d'un dossier de mission
// --------------------------------------------------------
async function processMissionFolder(folderHandle, folderName) {
  let xmlDir;
  try {
    xmlDir = await folderHandle.getDirectoryHandle("XML");
  } catch (err) {
    console.warn(`Dossier XML manquant dans ${folderName}`);
    return null;
  }

  const bienXml = await readXmlFile(xmlDir, "Table_General_Bien.xml");
  if (!bienXml) {
    console.warn(`Table_General_Bien.xml manquant ou invalide dans ${folderName}`);
    return null;
  }

  const mission = {};

  mission.numDossier = getXmlValue(bienXml, "LiColonne_Mission_Num_Dossier") || folderName;

  mission.donneurOrdre = {
    nom: getXmlValue(bienXml, "LiColonne_DOrdre_Nom"),
    entete: getXmlValue(bienXml, "LiColonne_DOrdre_Entete"),
    adresse: getXmlValue(bienXml, "LiColonne_DOrdre_Adresse1"),
    departement: getXmlValue(bienXml, "LiColonne_DOrdre_Departement"),
    commune: getXmlValue(bienXml, "LiColonne_DOrdre_Commune")
  };

  mission.proprietaire = {
    entete: getXmlValue(bienXml, "LiColonne_Prop_Entete"),
    nom: getXmlValue(bienXml, "LiColonne_Prop_Nom"),
    adresse: getXmlValue(bienXml, "LiColonne_Prop_Adresse1"),
    departement: getXmlValue(bienXml, "LiColonne_Prop_Departement"),
    commune: getXmlValue(bienXml, "LiColonne_Prop_Commune")
  };

  mission.immeuble = {
    adresse: getXmlValue(bienXml, "LiColonne_Immeuble_Adresse1"),
    departement: getXmlValue(bienXml, "LiColonne_Immeuble_Departement"),
    commune: getXmlValue(bienXml, "LiColonne_Immeuble_Commune"),
    lot: getXmlValue(bienXml, "LiColonne_Immeuble_Lot"),
    natureBien: getXmlValue(bienXml, "LiColonne_Immeuble_Nature_bien"),
    typeBien: getXmlValue(bienXml, "LiColonne_Immeuble_Type_bien"),
    typeDossier: getXmlValue(bienXml, "LiColonne_Immeuble_Type_Dossier"),
    description: getXmlValue(bienXml, "LiColonne_Immeuble_Description")
  };

  const missionsProgrammes = getXmlValue(bienXml, "LiColonne_Mission_Missions_programmees");
  mission.mission = {
    dateVisite: getXmlValue(bienXml, "LiColonne_Mission_Date_Visite"),
    dateRapport: getXmlValue(bienXml, "LiColonne_Mission_Date_Rapport"),
    missionsProgrammes,
    missionsEffectuees: decodeMissions(missionsProgrammes)
  };

  mission.operateur = {
    nomFamille: getXmlValue(bienXml, "LiColonne_Gen_Nom_operateur_UniquementNomFamille"),
    prenom: getXmlValue(bienXml, "LiColonne_Gen_Nom_operateur_UniquementPreNom"),
    certifSociete: getXmlValue(bienXml, "LiColonne_Gen_certif_societe"),
    numCertif: getXmlValue(bienXml, "LiColonne_Gen_num_certif")
  };

  // Conclusions détaillées depuis Table_Z_Conclusions.xml
  mission.conclusions = [];
  mission.dpe = null;

  const zConcl = await readXmlFile(xmlDir, "Table_Z_Conclusions.xml");
  if (zConcl) {
    for (const field of CONCLUSION_FIELDS) {
      const value = getXmlValue(zConcl, field.tag);
      if (value) {
        const cleanText = value.replace(/\s+$/g, "").replace(/\r/g, "");
        if (cleanText.trim()) {
          mission.conclusions.push({
            code: field.tag,
            label: field.label,
            text: cleanText.trim()
          });

          // Extraction DPE si c'est le champ DPE
          if (field.label === "DPE") {
            mission.dpe = parseDpeFromText(cleanText);
          }
        }
      }
    }
  }

  // Photo principale et étiquettes DPE à partir de l'arborescence
  mission.photoUrl = await getImageUrlIfExists(folderHandle, "photos/presentation.jpg");
  mission.photoPath = mission.photoUrl ? "photos/presentation.jpg" : null;

  mission.dpeImages = {
    energieUrl: await getImageUrlIfExists(folderHandle, "images/DPE_2020_Etiquette_Energie.jpg"),
    co2Url: await getImageUrlIfExists(folderHandle, "images/DPE_2020_Etiquette_CO2.jpg")
  };

  // Champs normalisés pour filtres texte (évite recalculs)
  const conclusionGlobalText = mission.conclusions.map((c) => c.text).join(" \n ");
  mission._norm = {
    conclusion: conclusionGlobalText.toLowerCase()
  };

  return mission;
}

// ----------------------------------------
// Filtres & rendu
// ----------------------------------------
function updateProgress(done, total, text) {
  const bar = $("#progressFill");
  const label = $("#progressText");
  let percent = 0;
  if (total > 0) {
    percent = Math.round((done / total) * 100);
  }
  bar.style.width = percent + "%";
  if (label) label.textContent = text || "";
}

function populateFilterOptions() {
  const doSelect = $("#filterDO");
  const propSelect = $("#filterProp");
  const opSelect = $("#filterOp");
  const typeSelect = $("#filterType");

  doSelect.innerHTML = "";
  propSelect.innerHTML = "";
  opSelect.innerHTML = "";
  typeSelect.innerHTML = "";

  const DOset = new Set();
  const PropSet = new Set();
  const OpSet = new Set();
  const TypeSet = new Set();

  for (const m of allMissions) {
    const doLabel = formatDonneurOrdre(m);
    if (doLabel) DOset.add(doLabel);

    const propLabel = formatProprietaire(m);
    if (propLabel) PropSet.add(propLabel);

    const opLabel = formatOperateur(m);
    if (opLabel) OpSet.add(opLabel);

    (m.mission.missionsEffectuees || []).forEach((t) => TypeSet.add(t));
  }

  [...DOset].sort().forEach((val) => {
    const opt = document.createElement("option");
    opt.value = val;
    opt.textContent = val;
    doSelect.appendChild(opt);
  });

  [...PropSet].sort().forEach((val) => {
    const opt = document.createElement("option");
    opt.value = val;
    opt.textContent = val;
    propSelect.appendChild(opt);
  });

  [...OpSet].sort().forEach((val) => {
    const opt = document.createElement("option");
    opt.value = val;
    opt.textContent = val;
    opSelect.appendChild(opt);
  });

  [...TypeSet].sort().forEach((val) => {
    const opt = document.createElement("option");
    opt.value = val;
    opt.textContent = val;
    typeSelect.appendChild(opt);
  });
}

function applyFilters() {
  const doValues = getSelectedOptions("#filterDO");
  const propValues = getSelectedOptions("#filterProp");
  const opValues = getSelectedOptions("#filterOp");
  const typeValues = getSelectedOptions("#filterType");
  const conclText = ($("#filterConclusion").value || "").trim().toLowerCase();

  const dpeClass = ($("#filterDpeClass").value || "").toUpperCase();
  const dpeCO2Class = ($("#filterDpeCO2Class").value || "").toUpperCase();

  const dpeConsoMin = parseFloat($("#filterDpeConsoMin").value.replace(",", ".")) || null;
  const dpeConsoMax = parseFloat($("#filterDpeConsoMax").value.replace(",", ".")) || null;
  const dpeCO2Min = parseFloat($("#filterDpeCO2Min").value.replace(",", ".")) || null;
  const dpeCO2Max = parseFloat($("#filterDpeCO2Max").value.replace(",", ".")) || null;

  filteredMissions = allMissions.filter((m) => {
    if (doValues.length) {
      const label = formatDonneurOrdre(m);
      if (!doValues.includes(label)) return false;
    }

    if (propValues.length) {
      const label = formatProprietaire(m);
      if (!propValues.includes(label)) return false;
    }

    if (opValues.length) {
      const label = formatOperateur(m);
      if (!opValues.includes(label)) return false;
    }

    if (typeValues.length) {
      const missionTypes = m.mission.missionsEffectuees || [];
      const ok = missionTypes.some((t) => typeValues.includes(t));
      if (!ok) return false;
    }

    if (conclText) {
      const c = m._norm?.conclusion ?? "";
      if (!c.includes(conclText)) return false;
    }

    // Filtres DPE
    if (dpeClass || dpeCO2Class || dpeConsoMin !== null || dpeConsoMax !== null || dpeCO2Min !== null || dpeCO2Max !== null) {
      const dpe = m.dpe;
      if (!dpe) return false;

      if (dpeClass && dpe.classEnergy !== dpeClass) return false;
      if (dpeCO2Class && dpe.classCO2 !== dpeCO2Class) return false;

      if (dpeConsoMin !== null && (dpe.conso == null || dpe.conso < dpeConsoMin)) return false;
      if (dpeConsoMax !== null && (dpe.conso == null || dpe.conso > dpeConsoMax)) return false;

      if (dpeCO2Min !== null && (dpe.co2 == null || dpe.co2 < dpeCO2Min)) return false;
      if (dpeCO2Max !== null && (dpe.co2 == null || dpe.co2 > dpeCO2Max)) return false;
    }

    return true;
  });

  renderTable();
  updateStats();
  updateExportButtonsState();
}

function resetFilters() {
  ["#filterDO", "#filterProp", "#filterOp", "#filterType"].forEach((sel) => {
    const el = $(sel);
    if (!el) return;
    Array.from(el.options).forEach((opt) => (opt.selected = false));
  });
  $("#filterConclusion").value = "";

  ["#filterDpeClass", "#filterDpeCO2Class"].forEach((sel) => {
    const el = $(sel);
    if (el) el.value = "";
  });
  ["#filterDpeConsoMin", "#filterDpeConsoMax", "#filterDpeCO2Min", "#filterDpeCO2Max"].forEach((sel) => {
    const el = $(sel);
    if (el) el.value = "";
  });

  filteredMissions = [...allMissions];
  renderTable();
  updateStats();
  updateExportButtonsState();
}

function getSelectedOptions(selector) {
  const select = $(selector);
  if (!select) return [];
  return Array.from(select.selectedOptions).map((o) => o.value);
}

function formatDonneurOrdre(m) {
  const d = m.donneurOrdre || {};
  const parts = [];
  if (d.entete) parts.push(d.entete);
  if (d.nom) parts.push(d.nom);
  return parts.join(" ").trim();
}

function formatProprietaire(m) {
  const p = m.proprietaire || {};
  const parts = [];
  if (p.entete) parts.push(p.entete);
  if (p.nom) parts.push(p.nom);
  return parts.join(" ").trim();
}

function formatOperateur(m) {
  const o = m.operateur || {};
  const parts = [];
  if (o.nomFamille || o.prenom) {
    parts.push([o.nomFamille, o.prenom].filter(Boolean).join(" "));
  }
  if (o.certifSociete) {
    parts.push("(" + o.certifSociete + ")");
  }
  return parts.join(" ").trim();
}

function renderTable() {
  const tbody = $("#resultsTable tbody");
  tbody.innerHTML = "";

  for (const m of filteredMissions) {
    const tr = document.createElement("tr");

    // 1) N° dossier
    const tdNum = document.createElement("td");
    tdNum.textContent = m.numDossier || "";
    tr.appendChild(tdNum);

    // 2) Donneur d'ordre
    const tdDO = document.createElement("td");
    tdDO.textContent = formatDonneurOrdre(m);
    tr.appendChild(tdDO);

    // 3) Propriétaire
    const tdProp = document.createElement("td");
    tdProp.textContent = formatProprietaire(m);
    tr.appendChild(tdProp);

    // 4) Adresse immeuble
    const tdAdr = document.createElement("td");
    const im = m.immeuble || {};
    tdAdr.textContent = [im.adresse, im.departement, im.commune]
      .filter(Boolean)
      .join(" ");
    tr.appendChild(tdAdr);

    // 5) Type / nature bien
    const tdType = document.createElement("td");
    tdType.textContent = [im.typeBien, im.natureBien, im.typeDossier]
      .filter(Boolean)
      .join(" / ");
    tr.appendChild(tdType);

    // 6) Dates
    const tdDates = document.createElement("td");
    const lines = [];
    if (m.mission.dateVisite) lines.push("Visite : " + m.mission.dateVisite);
    if (m.mission.dateRapport) lines.push("Rapport : " + m.mission.dateRapport);
    tdDates.textContent = lines.join("\n");
    tr.appendChild(tdDates);

    // 7) Diagnostiqueur
    const tdOp = document.createElement("td");
    tdOp.textContent = formatOperateur(m);
    if (m.operateur.numCertif) {
      const small = document.createElement("div");
      small.style.fontSize = "11px";
      small.style.color = "#6b7280";
      small.textContent = "Certif : " + m.operateur.numCertif;
      tdOp.appendChild(document.createElement("br"));
      tdOp.appendChild(small);
    }
    tr.appendChild(tdOp);

    // 8) Missions effectuées
    const tdMissions = document.createElement("td");
    (m.mission.missionsEffectuees || []).forEach((type) => {
      const span = document.createElement("span");
      span.className = "tag";
      span.textContent = type;
      tdMissions.appendChild(span);
    });
    tr.appendChild(tdMissions);

    // 9) Fiche mission
    const tdFiche = document.createElement("td");
    const btnFiche = document.createElement("button");
    btnFiche.className = "btn-link";
    btnFiche.textContent = "Ouvrir";
    btnFiche.addEventListener("click", () => openFicheModal(m));
    tdFiche.appendChild(btnFiche);
    tr.appendChild(tdFiche);

    // 10) Photo
    const tdPhoto = document.createElement("td");
    if (m.photoUrl) {
      const img = document.createElement("img");
      img.src = m.photoUrl;
      img.alt = "Photo présentation";
      img.className = "photo-thumb";
      img.addEventListener("click", () => openPhotoModal(m.photoUrl));
      tdPhoto.appendChild(img);
    } else if (m.photoPath) {
      const span = document.createElement("span");
      span.className = "photo-placeholder";
      span.textContent = "Chemin : " + m.photoPath;
      tdPhoto.appendChild(span);
    } else {
      const span = document.createElement("span");
      span.className = "photo-placeholder";
      span.textContent = "Aucune photo";
      tdPhoto.appendChild(span);
    }
    tr.appendChild(tdPhoto);

    tbody.appendChild(tr);
  }
}

function updateStats() {
  const statsText = $("#statsText");
  const total = allMissions.length;
  const filt = filteredMissions.length;
  statsText.textContent = `Missions : ${filt} affichées / ${total} scannées.`;
}

function updateExportButtonsState() {
  const hasData = filteredMissions.length > 0;
  $("#btnExportCSV").disabled = !hasData;
  $("#btnCopyClipboard").disabled = !hasData;
  $("#btnExportJSON").disabled = !allMissions.length;
}

// ----------------------------------------
// Fiche mission détaillée
// ----------------------------------------
function openFicheModal(mission) {
  currentFicheMission = mission;

  // Titre + sous-titre
  $("#ficheTitle").textContent = `Mission ${mission.numDossier || ""}`;
  const im = mission.immeuble || {};
  const addrParts = [im.adresse, im.commune, im.departement].filter(Boolean).join(" • ");
  $("#ficheSubtitle").textContent = addrParts || "";

  // Bloc infos administratives
  $("#ficheDO").textContent = formatBlocDonneurOrdre(mission);
  $("#ficheProp").textContent = formatBlocProprietaire(mission);
  $("#ficheImmeuble").textContent = formatBlocImmeuble(mission);
  $("#ficheMission").textContent = formatBlocMission(mission);

  // Photo principale
  const photoContainer = $("#fichePhotoContainer");
  photoContainer.innerHTML = "";
  if (mission.photoUrl) {
    const img = document.createElement("img");
    img.src = mission.photoUrl;
    img.alt = "Photo de présentation";
    img.addEventListener("click", () => openPhotoModal(mission.photoUrl));
    photoContainer.appendChild(img);
  } else {
    const span = document.createElement("span");
    span.className = "photo-placeholder";
    span.textContent = "Aucune photo de présentation disponible.";
    photoContainer.appendChild(span);
  }

  // DPE (bloc 2)
  const dpeInfo = $("#ficheDPEInfo");
  const dpeLink = $("#ficheDPELink");
  const dpeImages = $("#ficheDPEContainer");
  dpeInfo.textContent = "";
  dpeLink.innerHTML = "";
  dpeImages.innerHTML = "";

  const dpeConclusion = mission.conclusions.find((c) => c.label === "DPE");
  if (dpeConclusion) {
    dpeInfo.textContent = dpeConclusion.text;
  } else {
    dpeInfo.textContent = "Aucune conclusion DPE renseignée.";
  }

  if (mission.dpe && mission.dpe.ademeId) {
    const url = "https://observatoire-dpe-audit.ademe.fr/afficher-dpe/" + mission.dpe.ademeId;
    const a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = url;
    dpeLink.textContent = "Lien ADEME : ";
    dpeLink.appendChild(a);
  }

  if (mission.dpeImages) {
    if (mission.dpeImages.energieUrl) {
      const imgE = document.createElement("img");
      imgE.src = mission.dpeImages.energieUrl;
      imgE.alt = "Étiquette énergie";
      dpeImages.appendChild(imgE);
    }
    if (mission.dpeImages.co2Url) {
      const imgC = document.createElement("img");
      imgC.src = mission.dpeImages.co2Url;
      imgC.alt = "Étiquette CO₂";
      dpeImages.appendChild(imgC);
    }
  }

  // Synthèse par diagnostic (bloc 3)
  const diagsContainer = $("#ficheDiagsContainer");
  diagsContainer.innerHTML = "";

  if (mission.conclusions && mission.conclusions.length) {
    mission.conclusions.forEach((c) => {
      const card = document.createElement("div");
      card.className = "diag-card";

      const header = document.createElement("div");
      header.className = "diag-header";

      const title = document.createElement("div");
      title.className = "diag-title";
      title.textContent = c.label;

      const tag = document.createElement("span");
      tag.className = "diag-tag";
      tag.textContent = "Conclusion";

      header.appendChild(title);
      header.appendChild(tag);

      const body = document.createElement("div");
      body.className = "diag-body";
      body.textContent = c.text;

      card.appendChild(header);
      card.appendChild(body);
      diagsContainer.appendChild(card);
    });
  } else {
    const span = document.createElement("span");
    span.textContent = "Aucune conclusion renseignée dans Table_Z_Conclusions.xml.";
    diagsContainer.appendChild(span);
  }

  $("#ficheOverlay").classList.remove("hidden");
}

function closeFicheModal() {
  $("#ficheOverlay").classList.add("hidden");
  currentFicheMission = null;
}

function formatBlocDonneurOrdre(m) {
  const d = m.donneurOrdre || {};
  const lines = [];
  const nom = [d.entete, d.nom].filter(Boolean).join(" ");
  if (nom) lines.push(nom);
  if (d.adresse) lines.push(d.adresse);
  const loc = [d.commune, d.departement].filter(Boolean).join(" ");
  if (loc) lines.push(loc);
  return lines.join("\n");
}

function formatBlocProprietaire(m) {
  const p = m.proprietaire || {};
  const lines = [];
  const nom = [p.entete, p.nom].filter(Boolean).join(" ");
  if (nom) lines.push(nom);
  if (p.adresse) lines.push(p.adresse);
  const loc = [p.commune, p.departement].filter(Boolean).join(" ");
  if (loc) lines.push(loc);
  return lines.join("\n");
}

function formatBlocImmeuble(m) {
  const im = m.immeuble || {};
  const lines = [];
  if (im.description) lines.push(im.description);
  if (im.adresse) lines.push(im.adresse);
  const loc = [im.commune, im.departement].filter(Boolean).join(" ");
  if (loc) lines.push(loc);
  const lotParts = [im.typeBien, im.natureBien, im.typeDossier].filter(Boolean).join(" / ");
  if (lotParts) lines.push(lotParts);
  if (im.lot) lines.push("Lot : " + im.lot);
  return lines.join("\n");
}

function formatBlocMission(m) {
  const lines = [];
  if (m.mission) {
    if (m.mission.dateVisite) lines.push("Visite : " + m.mission.dateVisite);
    if (m.mission.dateRapport) lines.push("Rapport : " + m.mission.dateRapport);
    if (m.mission.missionsEffectuees && m.mission.missionsEffectuees.length) {
      lines.push("");
      lines.push("Diagnostics réalisés :");
      m.mission.missionsEffectuees.forEach((t) => lines.push(" • " + t));
    }
  }
  const opLabel = formatOperateur(m);
  if (opLabel) {
    lines.push("");
    lines.push("Opérateur : " + opLabel);
  }
  return lines.join("\n");
}

function exportCurrentFicheAsJSON() {
  if (!currentFicheMission) {
    alert("Aucune fiche mission ouverte.");
    return;
  }
  const payload = {
    numDossier: currentFicheMission.numDossier,
    donneurOrdre: currentFicheMission.donneurOrdre,
    proprietaire: currentFicheMission.proprietaire,
    immeuble: currentFicheMission.immeuble,
    mission: currentFicheMission.mission,
    operateur: currentFicheMission.operateur,
    conclusions: currentFicheMission.conclusions,
    dpe: currentFicheMission.dpe
  };
  const jsonStr = JSON.stringify(payload, null, 2);
  const fileName = `fiche_${currentFicheMission.numDossier || "mission"}.json`;
  downloadTextFile(jsonStr, fileName, "application/json");
}

// Modale photo plein écran
function openPhotoModal(url) {
  const overlay = $("#photoOverlay");
  const img = $("#modalPhoto");
  img.src = url;
  overlay.classList.remove("hidden");
}

function closePhotoModal() {
  $("#photoOverlay").classList.add("hidden");
  $("#modalPhoto").src = "";
}

// ----------------------------------------
// Exports & JSON (liste missions)
// ----------------------------------------
function exportFilteredAsCSV() {
  if (!filteredMissions.length) {
    alert("Aucune mission filtrée à exporter.");
    return;
  }
  const lines = ["num_dossier"];
  filteredMissions.forEach((m) => {
    const num = (m.numDossier || "").toString().replace(/"/g, '""');
    lines.push(`"${num}"`);
  });
  const csvContent = lines.join("\r\n");
  downloadTextFile(csvContent, "missions_filtrees.csv", "text/csv");
}

async function copyFilteredToClipboard() {
  if (!filteredMissions.length) {
    alert("Aucune mission filtrée à copier.");
    return;
  }
  const text = filteredMissions.map((m) => m.numDossier || "").join("\n");
  try {
    await navigator.clipboard.writeText(text);
    alert("Liste des numéros copiée dans le presse-papier.");
  } catch (err) {
    console.error("Erreur lors de la copie dans le presse-papier", err);
    alert("Impossible de copier dans le presse-papier dans ce navigateur.");
  }
}

function exportAllAsJSON() {
  if (!allMissions.length) {
    alert("Aucune mission à exporter.");
    return;
  }
  const payload = {
    version: 2,
    exportedAt: new Date().toISOString(),
    missions: allMissions.map((m) => ({
      ...m,
      photoUrl: null,
      dpeImages: { energieUrl: null, co2Url: null }
    }))
  };
  const jsonStr = JSON.stringify(payload, null, 2);
  downloadTextFile(jsonStr, "missions_export.json", "application/json");
}

function downloadTextFile(content, fileName, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function onImportJSON(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const text = e.target.result;
      const data = JSON.parse(text);
      if (Array.isArray(data)) {
        allMissions = data;
      } else if (data && Array.isArray(data.missions)) {
        allMissions = data.missions;
      } else {
        throw new Error("Format JSON inattendu");
      }

      // On nettoie les éventuels blobUrl / images DPE
      allMissions.forEach((m) => {
        if (m.photoUrl) m.photoUrl = null;
        if (!m.dpeImages) {
          m.dpeImages = { energieUrl: null, co2Url: null };
        } else {
          m.dpeImages.energieUrl = null;
          m.dpeImages.co2Url = null;
        }
      });

      filteredMissions = [...allMissions];
      populateFilterOptions();
      renderTable();
      updateStats();
      updateExportButtonsState();
      updateProgress(allMissions.length, allMissions.length, "Base JSON chargée (sans rescanner les dossiers).");
      if (allMissions.length > 0) {
        $("#filtersSection").classList.remove("hidden-block");
      }
    } catch (err) {
      console.error("Erreur de lecture du JSON", err);
      alert("Erreur lors de la lecture du fichier JSON.");
    } finally {
      event.target.value = "";
    }
  };
  reader.readAsText(file, "utf-8");
}
