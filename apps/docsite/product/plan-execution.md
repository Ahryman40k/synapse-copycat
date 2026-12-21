# Plan d'exécution

Issu d'un débat à trois rôles — architecture, UX, avocat du diable — mené en
lecture seule sur l'état du dépôt au commit `ccd6430`. Chaque fait porte sa
référence, vérifiée dans le code ou dans la source du daemon OpenRazer, jamais
dans nos propres documents. Là où nous ne savons pas, c'est écrit.

Les deux questions ouvertes de la synthèse ont été tranchées par le mainteneur :

- **Périphériques disponibles** : souris Razer, **clavier Razer**, casque / tapis
  / accessoire Razer, **guirlande Twinkly**. Les quatre.
- **Les quatre sections d'éclairage Razer** : **supprimées**. La guirlande est
  exclue de cette décision — c'est le seul contrôle par périphérique du produit
  qui atteigne réellement du matériel.

La démolition passe donc **première**.

---

## Étape 0 — une heure, zéro ligne de code

Huit gestes sur le build actuel. Ils viennent avant le reste parce que leurs
résultats peuvent réordonner ce qui suit, et parce qu'ils lèvent la moitié de la
définition du « terminé » que rien d'autre ne peut lever.

**Protocole, sans lequel l'heure est perdue.** Arrêter le faux daemon et démarrer
le vrai : le backend ne distingue pas les deux (CLAUDE.md §1), et s'ils partagent
le bus la mesure porte sur le premier qui répond. Puis énumérer les vraies séries
avant toute édition — `frame_budget.rs:23-25` cible des séries codées en dur du
_faux_ daemon, et rien ne dit que le clavier est un Huntsman Elite 9×22.

| #   | Geste                                                                                                                          | Ce qu'un échec prouve                                                                                       |
| --- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| 1   | **Budget de trame sur le vrai clavier** — `cargo test --test frame_budget -- --ignored --nocapture`, trois constantes de série | La mesure la plus importante du plan (voir ci-dessous)                                                      |
| 2   | **Twinkly + clavier dans une même ambiance**                                                                                   | La seule chose que ce produit fait que personne d'autre ne fait, et qu'aucun test ne peut atteindre         |
| 3   | **Rebrancher le clavier à chaud** pendant qu'un groupe tourne sur une ambiance **immobile**                                    | Confirme ou infirme l'étape 5 avant qu'on la construise                                                     |
| 4   | **`0014`** — glisser la souris dans un groupe **arrêté**                                                                       | Le seul défaut que le mainteneur a signalé lui-même                                                         |
| 5   | **Clavier + casque**, arc-en-ciel + pulsation                                                                                  | Le seul test réel d'un argument tranché en théorie                                                          |
| 6   | **Retirer un appareil du groupe qui tourne** (bouton `Move`), ambiance immobile                                                | L'ampleur d'**un seul** rebuild — imperceptible : `split_off()` est du confort ; franc : c'est une exigence |
| 7   | **Trim matériel à 50 %** pendant qu'un groupe tourne à 100 %                                                                   | Le firmware plafonne-t-il, ou ignore-t-il l'appel en mode custom ? Indéduisible d'ici                       |
| 8   | **Aperçu à l'écran contre le clavier réel**, côte à côte                                                                       | Orientation des rangées, sens des colonnes, ordre du mapping                                                |

### Pourquoi le geste 1 domine tous les autres

L'en-tête de `frame_budget.rs` dit que ses 700 µs sont _« le plancher sous lequel
aucun appareil réel ne peut descendre, jamais ce qu'un appareil fera
réellement »_. Un faux appareil écrit dans un fichier ; un vrai poursuit vers un
rapport USB HID que le firmware doit accepter.

Toute la conception du moteur en découle : 9 rangées × 700 µs = 6,3 ms dans un
budget de 33 ms, donc « on peut peindre chaque image ». **Si un vrai Huntsman met
3 ms par rangée, c'est 27 ms sur 33** — le moteur est à sa limite avec un seul
appareil, et `draw_every`, la cadence, le plancher sur `every` et le refus des
effets matériels changent tous de réponse.

Les trois constantes couvrent 9×22, 4×6 et 1×14 : sur du vrai matériel ce n'est
donc pas un point mais **la courbe coût/rangées**, précisément l'hypothèse sur
laquelle repose le diff par rangées.

### Pourquoi le geste 8 ne peut pas être remplacé par un test

`frame.rs:190` encode une rangée comme `[index, colonne de début, colonne de fin,
pixels…]`. **Rien ne vérifie que la rangée 0 est la rangée physique du haut, que
la colonne 0 est à gauche, ni que l'ordre des rangées du driver est celui du
compositeur** — ce sont des conventions du firmware. La fixture dorée de l'étape 3
compare Rust et TypeScript, **tous deux du même côté du mapping** ; une propriété
non plus, « une vague voyage » étant vraie dans les deux sens. Deux
implémentations peuvent s'accorder parfaitement et peindre le clavier à l'envers.

⚠️ **Précondition sur l'immédiat n°3** : rapprocher l'aperçu des contrôles
augmente la confiance qu'on lui accorde. Si l'aperçu ment, le rapprocher rend le
mensonge plus crédible. L'accord aperçu/clavier se vérifie **avant ou pendant** le
déplacement, jamais après.

---

## 1 — La démolition

Décidée par le mainteneur. Elle n'écrit rien, ne coûte aucune vérification
matérielle, et fait cesser le mensonge sans une ligne de code neuf.

Deux actes distincts : **retirer de la surface** (réversible, change ce qu'on
promet) et **supprimer le composant** (affirme « jamais »).

|                                       | acte                        | justification                                                                                                                                                                                                                      |
| ------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| les quatre sections d'éclairage Razer | **supprimer**               | doublon du panneau d'ambiance ; `check_free` en fait une invariante brisée, pas une question de goût                                                                                                                               |
| staging DPI                           | **garder et câbler**        | `mamba.py` publie `setDPIStages`/`getDPIStages`/`availableDPI` — 41 souris sur 113, **pas le Basilisk**                                                                                                                            |
| panneau d'extinction                  | **supprimer**               | classe vide, case non liée, rien pour la soutenir                                                                                                                                                                                  |
| pipeline image caméra                 | **supprimer**               | zéro endpoint les motifs caméra dans tout le daemon                                                                                                                                                                                |
| snap-tap                              | **retirer de la surface**   | absent des quatre fixtures                                                                                                                                                                                                         |
| rebinding de touches                  | **retirer, garder le code** | `addMacro(touche, séquence_json)` est une table de macros-séquences ; aucune primitive « A envoie B ». Un éditeur de macros est constructible, le panneau actuel promet autre chose. ⚠️ Le spike de `0019` n'a **jamais** été fait |
| gaming mode, réglages Power           | **retirer, garder**         | personne n'a confirmé « jamais »                                                                                                                                                                                                   |
| DPI, batterie, polling rate           | **garder et câbler**        |                                                                                                                                                                                                                                    |
| **`strip-page` (guirlande)**          | **exclue, alignée**         | seul appelant réel de `run_capability`                                                                                                                                                                                             |

⚠️ **La `strip-page` ne part pas.** La supprimer ramènerait à zéro les appelants
de `run_capability` — recréer le motif « code fini sans appelant » dans le geste
même qui le dénonce.

### Trois états dans la phrase, jamais dans des contrôles grisés

| état                                             | phrase                       |
| ------------------------------------------------ | ---------------------------- |
| l'appareil ne sait pas                           | _Not answered_               |
| l'appareil sait, **nous** n'avons pas implémenté | _Not implemented yet_        |
| l'appareil sait, nous savons, le groupe pilote   | la ligne du moteur + le lien |

Sans les trois, écrire _« Not answered »_ devant les 38 méthodes d'éclairage du
Basilisk attribuerait **notre** lacune à son matériel.

---

## 2 — Les correctifs à coût de vérification nul

1. **`day_fraction()` en heure locale** (`runner.rs:397`). La luminosité
   circadienne est en UTC — le soir arrive une à deux heures trop tard, tous les
   jours, dans le seul canal du produit qui suit l'horloge. Le seul test qui la
   touche vérifie que la valeur est dans `[0,1)` : **il passe sur une réponse
   fausse.**
2. **Libellés visibles sur `syn-slider`** + six appels. Six curseurs du panneau
   d'ambiance portent des noms corrects — « Rainbow speed », « Wave width »… —
   que **seul un lecteur d'écran entend** : `syn-slider` ne rend `ariaLabel` qu'en
   `[attr.aria-label]`, là où `syn-select` projette `<label>` **et**
   `<ng-content>`. À corriger avant d'ajouter les curseurs de luminosité et DPI.
3. **L'aperçu dans le `<details>` ouvert** de la carte de groupe. La bonne
   disposition existe déjà, sur `/studio` — la page qui ne sait rien enregistrer.
   Mesuré : aperçu à y=158, curseur de largeur de vague à y=585, et l'écart
   grandit quand la source s'enrichit. Le `<details>` reste fermé par défaut.
4. **Le ternaire « Rainbow »** de `group-card.ts` : une palette de fond d'écran
   est annoncée « Rainbow ».
5. **`groupsResolver` sur `/backgrounds`** : seul `/dashboard` a des resolvers ;
   un rafraîchissement ne trouve aucun groupe.
6. **La guirlande — une condition Rust et deux libellés.** Bug reproductible en
   quatre clics.

   La ligne de partage n'est ni le panneau ni le périphérique : c'est **le
   contrôle**, et le critère est _« écrit-il dans quelque chose que le moteur
   réécrit ? »_
   - `set_color` écrit dans un **registre persistant** (`device.rs:163` :
     _« Stored, not necessarily shown »_). Aucun conflit. **Reste actif.**
   - Le `set_mode(Color)` qui suit (`capability.rs:162`) est gardé par
     `is_lit()`, et `is_lit()` compte `Rt` comme allumé — il **arrache** la
     guirlande au moteur, qui la réassère sous 4 s. **Une ligne : ne basculer que
     si aucun moteur ne pilote.**
   - `TwinklySetPower` : **désactivé** en groupe, en nommant le groupe.

   Libellés : _« Enregistré sur la guirlande. All devices pilote son affichage
   pour l'instant : cette couleur est celle qu'elle montrera une fois allumée
   hors de Synapse. »_ et _« Dans All devices — le groupe décide si elle est
   allumée. »_

7. **Lire le trim au lieu de le supposer.** Le moteur ne lit jamais
   `matrix_brightness`. Trim à 0 : l'appareil est noir, le moteur peint, et
   l'en-tête affirme `In All devices, showing one averaged colour at 30 Hz`.
   **Elle ment** — même famille que la jauge à 62 %. `GetBrightness` est déjà
   dans le `CATALOGUE`.
8. **Retirer le `62 %` codé en dur.**

---

## 3 — `capabilities` sur le fil : la condition de tout le reste

`commands::capabilities` est enregistré (`lib.rs:63`) et **n'a aucun appelant
TypeScript** — il n'est pas même déclaré dans `BackendCommands`. `0006` a livré un
backend que rien ne peut atteindre : quatrième occurrence du motif après
`stop_all`, `preview()` et le panneau d'extinction.

Sa signature est `Vec<String>`. **C'est le seul moment de la vie du projet où la
remodeler est gratuit.**

Forme cible : `Discovered { capabilities, surface, domaines }`, calculée par
**une** fonction appelée à la fois par `commands::capabilities` et par
`Runner::attach` — donc l'interface ne peut pas diverger du moteur, c'est le même
calcul.

- **`surface`** = ce que le moteur _ouvrira_ : `Painted{rows,cols}` /
  `Approximated` / `Streamed{leds}`. **Pas la géométrie brute.** Un Basilisk est
  1×14 ; un aperçu à 14 colonnes montrerait une vague que le moteur ne rendra
  jamais. _L'aperçu serait plus beau que la réalité, sur la page dont le seul
  travail est de dire la vérité._
- **`domaines`, par participant** = les bornes, et l'**arité** qui s'en dérive.

### La règle du domaine

> Un contrôle en écriture se rend depuis son **domaine**, jamais depuis sa
> **méthode** ; et aucun contrôle ne rend une valeur qu'il n'a pas lue.

Trois cas, et ils couvrent tout :

1. **Domaine universel par construction** — une proportion, ou une plage bornée
   et dense où toute valeur est valide. Rendable dès que la méthode est
   découverte.
2. **Domaine publié par l'appareil** — `availableDPI`, `getSupportedPollRates`,
   `getDPIStages`. Le contrôle se rend **depuis la réponse**, et **une liste vide
   est l'absence du contrôle, pas un sélecteur vide**.
3. **Ni l'un ni l'autre** — pas de contrôle. C'est le cas de la jauge à 62 %.

**Pourquoi la méthode ne suffit pas**, et c'est ce qu'on a mis le plus longtemps
à voir. `mamba.py:154-171`, dans `setDPI` lui-même :

```python
if 'available_dpi' in self.METHODS:
    if dpi_y > 0:
        raise RuntimeError("Devices with available_dpi are expected to have only one DPI value set…")
    if dpi_x not in self.AVAILABLE_DPI:
        raise RuntimeError("Provided DPI … is not in available_dpi values: …")
```

Notre `SetDpi { x, y }` envoie les deux inconditionnellement. **La découverte par
méthode répond « supporté » et l'appel échoue quand même**, parce que la forme de
l'argument dépend d'une _autre_ capacité. L'arité s'en dérive donc, elle n'est pas
un champ : `availableDPI` non vide → sélecteur cranté, un axe, aucune option
X/Y ; absent → un curseur `100 … maxDPI` plus une case « régler X et Y
séparément », l'écriture par défaut étant `(v, v)`.

_(Réel sur le fil, jamais déclenché sur le matériel connu : 2 classes de souris
sur 113, aucune dans nos fixtures. La règle se justifie par la correction et par
le fait que nous ignorons quelles souris seront branchées — pas par un défaut
reproductible ce soir.)_

**Une inconnue est déjà résolue** : `chroma_keyboard.py:23-49` borne la
luminosité à **0..100** aux deux extrémités et convertit lui-même en 0..255. La
valeur va dans le `CATALOGUE`, pas dans une convention.

⚠️ **Les listes de capacités du mock sont produites par le test Rust contre le
faux daemon**, jamais écrites à la main. `app.config.ts:64` documente le mode de
défaillance : _« both halves were invented here and agreed with each other »_.
Une liste inventée ne décale pas un identifiant — elle **choisit quels contrôles
s'affichent**, dans le mode où toute la surface sera construite.

⚠️ **Seul poste du plan dont le coût est inconnu.** L'estimation initiale s'est
révélée basse trois fois de suite.

---

## 4 — `0014` par la sélection de surface pilotée par la découverte

`Runner::attach` (`runner.rs:154-163`) choisit entre peindre et approximer à
partir de `can_hold_a_picture()` — c'est-à-dire `led_count() > 1` — sans jamais
vérifier que l'appareil publie `setKeyRow`/`setCustom` (`painter.rs:103`, `:106`)
ou `setStatic` (`runner.rs:286`, **le chemin chaud, à chaque image**).

Le moteur ne survit que par chance : le Basilisk n'a pas `setStatic` mais se
trouve peint, le Kraken n'a pas `setKeyRow` mais se trouve approximé.

**Et la chance est déjà perdue sur des modèles nommables.**
`RazerDeathAdderChroma` et `RazerCobra` ont des zones, pas de matrice, et pas de
`setStatic` global. `HAS_MATRIX = False` par défaut (`device_base.py:38`) →
`Approximated` → appel d'une méthode absente → `GIVE_UP_AFTER = 30` → **le runner
abandonne la souris en une seconde.** Elles ne sont éclairables par **aucun**
chemin du produit. _(Deux modèles nommés ; ampleur non établie — le balayage ne
résout pas l'héritage.)_

`darken()` se supprime : c'est une seconde implémentation, moins bonne, de
`Runner::rest()`. Le ticket `0014` est cadré à la mauvaise couche — il vise un
appelant froid d'une décision cassée.

⚠️ **Repli obligatoire, écrit avant le code : une découverte qui échoue retombe
sur le comportement actuel, elle ne refuse pas le participant.** Sinon on répare
un défaut latent en en créant un observable.

**Item non chiffré : `Surface::Zoned`** — N zones découvertes composées comme une
matrice 1×N. Le seul chemin qui allume ces souris, et il ne met aucun contrôle par
zone dans l'interface.

---

## 5 — `Painter::forget()` au démarrage d'un runner

Son commentaire réclame trois cas — _« un effet matériel, un autre client, ou le
daemon restaurant sa persistance au démarrage »_ — et **aucun n'est câblé** :
`forget()` n'est appelé que depuis l'échec d'une trame (`runner.rs:239`).

Sans elle, une peinture extérieure ne produit pas un clignotement mais un **état
figé** : le `Painter` calcule les rangées qui diffèrent de ce qu'il croit
affiché, une ambiance immobile en donne zéro, `dirty.is_empty()` → `Ok(0)`, et
**aucun octet ne part**. L'appareil garde la couleur intruse indéfiniment pendant
que le moteur croit peindre.

C'est la seule réponse possible aux écrivains que nous ne contrôlerons jamais —
`polychromatic`, `openrazer-cli`, le daemon lui-même. Une ligne.

---

## 6 — Le gestionnaire de fonds, au périmètre spécifié

Dans cet ordre, et l'ordre compte :

**décodage unique → `spawn_blocking` + parallèle → paresseux par tuile → cache →
plusieurs répertoires.**

`describe()` (`wallpapers.rs:105`) ouvre chaque image **deux fois** —
`palette::thumbnail` puis `palette::extract` — alors que
`palette::extract_from(&DynamicImage, …)` est déjà public. Et
`commands::wallpapers` est un `async fn` qui décode un dossier entier de façon
synchrone et séquentielle, immobilisant un worker tokio.

**Mesuré sur 24 JPEG 3840×2160, build release :**

|                        | total       | par image  |
| ---------------------- | ----------- | ---------- |
| tel quel (2 décodages) | 1,796 s     | 74,8 ms    |
| un décodage            | 1,210 s     | 50,4 ms    |
| un décodage, 8 fils    | **0,201 s** | **8,4 ms** |

**8,9× sans ajouter le moindre état.** Les deux premières étapes passent avant le
cache parce que 74,8 ms contre 8,4 ms par image change de deux ordres de grandeur
la réponse à « à partir de combien d'images faut-il un cache ».

Un chiffre pour la décision : ~36 Ko de base64 par vignette font **~7 Mo de JSON
en une seule réponse** pour 200 fonds. Un cache rend ça rapide à régénérer, pas
petit — c'est la récupération paresseuse par tuile qui le règle, et elle rend le
cache _plus_ utile : il sert alors exactement un appel par tuile.

**Les fonds d'écran obtiennent leur propre fichier.** `persistence::load()` refuse
le **fichier entier** sur `TooNew` (`persistence.rs:84`) : mettre les répertoires
de fonds dans `groups.json` ferait qu'un futur changement de forme des fonds
ferait perdre les **groupes**.

Rappel : `ColourSource::Palette` existe déjà sur le fil, et
`runner::preview(ambience, geometry, elapsed)` existe et n'est appelé par rien.
« Appliquer une palette à un groupe » est un `set_group_ambience` — **aucune
commande nouvelle**. Ce qui manque est la provenance (`{kind:'wallpaper', path}`
sur l'ambiance), et c'est une seconde raison de séparer les deux fichiers.

---

## 7 — La surface unique par appareil

Un dialogue, pas d'onglets. Le contenu vient de `capabilities(participant)`, pas
de `device.kind` — ce qui efface au passage la divergence de vocabulaire
(`DeviceKind` a `headset`, l'union TypeScript ne l'a pas : un Kraken n'est pas
représentable aujourd'hui). Et **`0020` devient sans objet** plutôt que corrigé :
il n'y a plus d'onglets dont l'état se perde.

Ordre **par domaine**, pas par envie :

**batterie** (proportion + booléen, lecture pure, zéro invention) → **luminosité**
(proportion, bornée 0..100) → **DPI** (`availableDPI`, repli plage bornée) →
**polling rate** (`getSupportedPollRates`) → **staging DPI** (`getDPIStages` rend
la table _et_ l'étage actif).

**Le trim n'est pas un doublon de la luminosité d'ambiance.** `setBrightness`
écrit dans `matrix_brightness`, un attribut sysfs **distinct de la matrice** : un
gain en aval de ce que la matrice contient. Deux étages, comme un fader de piste
et un fader master — et nécessaire ici, un clavier à 22 LED par rangée étant
physiquement plus lumineux qu'une souris à 14 à valeur d'ambiance égale. Le défaut
est le **nom** : celui de l'appareil s'appelle **« Trim »**, avec la phrase qui dit
qu'il compose. Sinon les 25 % d'une ambiance à 50 % sur un appareil à 50 % sont
une surprise au lieu d'un résultat attendu. `set_persistence` confirme
l'asymétrie : le trim survit à l'arrêt du groupe, la luminosité d'ambiance non.

**Puis la tranche verticale** — deux ou trois contrôles câblés de bout en bout et
vérifiés par le mainteneur, dont le **but est de mesurer ce que coûte réellement
la vérification d'un contrôle**, chiffre que personne ne connaît. Choix proposé :
la luminosité sur le clavier, l'étape 0 ayant déjà tranché sa borne.

---

## Ce que l'architecture devient

- **La découverte est la source unique** — une fonction, deux appelants,
  impossible de diverger.
- **`Surface` devient un trait**, après l'étape 4 et non avant : extraire
  l'abstraction autour d'une décision cassée la fige. Trois lectures
  indépendantes de `starts_with("twinkly-")` (`state.rs:255`, `:369`,
  `runner.rs:121`) se réduisent à une, via un registre de sources de protocole.
- **Le vocabulaire d'erreur se sépare.** `openrazer::BackendError` sert d'erreur
  à toute l'application : un échec de _fond d'écran_ devient
  `BackendError::Protocol` (`commands.rs:175`), et `GroupError` — déjà structuré —
  est stringifié par `start_group`/`stop_group`/`remove_group`. Deux formes
  d'erreur sur une surface de commandes signifient que le frontend ne peut pas
  écrire un seul gestionnaire. À faire avec `0013`.

## Ce que nous ne recommandons pas

- **Le CLI comme troisième canal**, avant que le rôle du second (MCP) soit
  confirmé. `mcp/mod.rs` n'expose d'ailleurs pas `run_capability` : l'argument
  « trois canaux » ne tient pas aujourd'hui pour les écritures de capacité.
- **Les effets Chroma matériels comme stratégie d'approximation.** Un effet
  firmware possède couleur **et** mouvement : la composition à trois canaux
  disparaît, et le Kraken — qui n'a **aucune** interface de luminosité
  (`dbus_backend.rs:299`) — resterait à pleine intensité toute la nuit pendant que
  le clavier suit le circadien. Et l'argument décisif est logique, pas
  budgétaire : `runner.rs:280` garde déjà l'écriture derrière
  `if *showing != Some(colour)`, donc une ambiance immobile n'envoie rien après la
  première trame — **le cas où l'optimisation s'applique est le cas où elle est
  fausse.** Le défaut réel sous-jacent est plus petit : la cadence est choisie sur
  le coût mesuré, jamais sur l'information, donc une surface d'un pixel redessine
  à chaque tick. Un plancher sur `every` dérivé de la géométrie suffit.
- **Un refus d'écriture concurrente imposé en Rust.** Un invariant « un seul
  écrivain » ne peut pas être complet, le daemon ayant d'autres clients par
  construction. Mieux vaut s'en remettre (étape 5) qu'interdire à moitié au prix
  d'un verrou sur le chemin chaud. À noter : `run_capability` ne prend jamais le
  verrou du conductor, `start_group` si — un refus écrit comme contrôle préalable
  ne serait donc même pas atomique.

---

## Trois faits du corpus qui sont faux

| Le corpus affirme                      | La vérité                                                                                                                                                                  |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0023` bloque l'empaquetage            | Identifiant `dev.ahryman.synapse`, les trois bundles existent                                                                                                              |
| Aucun appareil n'expose les étages DPI | `setDPIStages`/`getDPIStages` existent — **41 souris sur 113**, mais pas le Basilisk                                                                                       |
| Cinq contrôles sont inconstructibles   | **Deux** confirmés absents (snap-tap, caméra), un mal spécifié (le remapping n'existe pas ; les macro-séquences oui), **un présent** (staging DPI), un hors domaine (DPMS) |

Le premier venait d'un document rédigé dans le commit **suivant** celui qui
corrigeait le problème (`ccd6430` après `5b7b589`) : il n'a pas vieilli, **il est
né faux**. Le second d'une sonde ayant lu **notre crate** en croyant lire le
daemon.

`features.md` §5-B est faux sur trois lignes : `CapabilityRequest` a dix-neuf
variantes et **aucune** pour le polling rate, l'idle time, le seuil de batterie
faible ou le gaming mode. Quatre groupes de contrôles seulement sont réellement
frontend-only. **Toute séquence se construit depuis `CATALOGUE`, jamais depuis
cette table.**

---

## La limite honnête

**Rien de ce plan ne repose sur du matériel réel.** Le faux daemon prouve la forme
d'un appel et la découverte ; jamais la latence, le firmware, le lien sans fil, ni
ce à quoi une image ressemble. Aucune guirlande Twinkly n'a jamais répondu à ce
projet — et aucun test ne le pourra, le faux daemon ignorant son protocole.

Ce n'est plus une limite du projet : **les quatre types d'appareils sont sur ce
bureau.** C'en est une du plan, et l'étape 0 la lève en une heure. Deux de ses
gestes ne valident pas, ils **mesurent** — l'échelle réelle d'une trame sur un
clavier, et l'ampleur d'un rebuild. Les placer à la fin les transformerait en
contrôle qualité ; les placer avant en fait des entrées.

Un dernier chiffre pour l'échelle. Le Basilisk publie **~58 méthodes, dont 38
d'éclairage réparties sur quatre zones**. Notre `CATALOGUE` en a dix-neuf et n'en
couvre **aucune** — et cela n'a aucune importance : le moteur éclaire déjà cette
souris correctement, en 1×14, sans en toucher une seule. **Le trou est dans la
surface par appareil, pas dans l'ambiance.**

---

## Les deux règles qui survivront aux tâches

> **La source de vérité est la couche dont on parle** — et « ça marche sur le
> fil » n'est pas « ça casse chez lui ». Pour « OpenRazer expose-t-il X », c'est
> le daemon : ni `libs/openrazer`, ni `features.md`.

> **Une réfutation économise une vérification quand elle montre que le cas est
> vide, pas quand elle montre qu'il est improbable.** Sans cette borne, « c'est
> logiquement réglé » devient une excuse pour ne rien brancher.

Sur tout ce débat, chaque affirmation qui s'est révélée fausse l'était pour la
même raison : quelqu'un avait lu une couche à la place d'une autre. Aucune ne
venait d'un défaut de raisonnement.
