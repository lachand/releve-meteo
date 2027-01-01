package fr.releve.meteo

/*
 * Le style visuel d'un widget : ce que la page appelle une direction (carnet, console, gazette, ciel,
 * lisible). Les widgets sont dessines en Kotlin, hors de la page : ils ne lisent pas le CSS. La page dit
 * le style choisi (pont `setLook`) et ce fichier dit ce que chaque style devient sur un widget. Tout y est
 * du Kotlin pur, essaye sans telephone (WidgetStyleTest) ; les couleurs viennent du fichier genere
 * WidgetLookData.kt, lu dans les jetons de la page.
 *
 * Ce que Glance ne sait pas faire est dit ici plutot que contourne en silence : il n'y a pas de polices
 * hebergees dans un widget (un texte n'y prend qu'une famille DU SYSTEME, nommee : « serif », « monospace »...),
 * ni d'ombre, ni de degrade, ni de trait pointille. Chaque style prend donc la famille du systeme la plus proche
 * de sa police (voir `Faces`), et les formes qu'un widget sait dessiner : coins, cadre, filets pleins.
 */

/** Les roles de couleur d'un widget, dans l'ordre de `WidgetLookData.ROLES`. */
enum class WidgetRole(val key: String) {
    PAPER("paper"),
    PANEL("panel"),
    LINE("line"),
    INK("ink"),
    FAINT("faint"),
    MARGIN("margin"),
    ALERT("alert"),
    RAIN("rain"),
    SUN("sun"),
    MOON("moon"),
    CLOUD("cloud"),
    CLOUD_DARK("cloudDark"),
    DROP("drop"),
    FLAKE("flake"),
    BOLT("bolt"),
}

/** Ce que dit un texte : le corps des phrases, les chiffres (temperatures, heures, quantites), les titres en petit. */
enum class Face { BODY, FIGURE, CAPS }

/**
 * Les familles de polices du SYSTEME d'un style, par leur nom Android (`null` : la police du telephone).
 * Glance pose la famille par `TypefaceSpan(nom)` : un nom inconnu du telephone retombe sur sa police par
 * defaut, jamais sur une erreur. Aucune police hebergee ne peut passer par la.
 */
class Faces(private val body: String?, private val figure: String?, private val caps: String?) {
    fun family(face: Face): String? =
        when (face) {
            Face.BODY -> body
            Face.FIGURE -> figure
            Face.CAPS -> caps
        }

    /** Les noms de famille qu'utilise ce style. */
    fun names(): List<String> = listOfNotNull(body, figure, caps)

    companion object {
        /** Les seules familles que Android garantit : celles de son fichier fonts.xml, sur tous les telephones. */
        val SYSTEM_FAMILIES: Set<String> =
            setOf(
                "sans-serif",
                "sans-serif-light",
                "sans-serif-medium",
                "sans-serif-condensed",
                "serif",
                "monospace",
            )
    }
}

/**
 * La feuille du widget : coins, cadre, filet de marge a gauche, filet du haut. Les epaisseurs sont en dp.
 * Un cadre (`borderDp`) se dessine par deux fonds emboites : Glance n'a pas de trait de contour.
 */
class FrameShape(
    val cornerDp: Int,
    val borderDp: Int = 0,
    val borderRole: WidgetRole = WidgetRole.LINE,
    /** Le filet plein du bord gauche (le carnet : la marge rouge), et le meme sur la vignette, plus serre. */
    val barDp: Int = 0,
    val miniBarDp: Int = 0,
    val barRole: WidgetRole = WidgetRole.MARGIN,
    /** Le filet plein du haut (0 : aucun) ; `doubleTopRule` : un second filet fin dessous, comme un titre de journal. */
    val topRuleDp: Int = 0,
    val topRuleRole: WidgetRole = WidgetRole.INK,
    val doubleTopRule: Boolean = false,
    /** Marge interieure en plus (coins tres arrondis : le texte ne doit pas s'y glisser). */
    val paddingExtraDp: Int = 0,
) {
    init {
        // La marge rouge et le cadre se dessinent tous deux par le fond et le bord de la feuille (voir WidgetFrame) :
        // un style n'a que l'un des deux. Un cadre peut en revanche porter un filet en haut (la console).
        require(!(barDp > 0 && (borderDp > 0 || topRuleDp > 0))) { "une marge ne se combine ni avec un cadre ni avec un filet du haut" }
        require((barDp > 0) == (miniBarDp > 0)) { "la marge existe sur la vignette si et seulement si elle existe ailleurs" }
        require(!doubleTopRule || topRuleDp > 0) { "un double filet a besoin d'un filet" }
        require(cornerDp >= 0 && borderDp >= 0 && barDp >= 0 && topRuleDp >= 0 && paddingExtraDp >= 0) { "une epaisseur n'est jamais negative" }
    }

    /** Hauteur du filet du haut, avec l'intervalle et le filet fin du double filet. */
    fun topRuleHeightDp(): Int =
        when {
            topRuleDp == 0 -> 0
            doubleTopRule -> topRuleDp + DOUBLE_GAP_DP + DOUBLE_THIN_DP
            else -> topRuleDp
        }

    /** Place prise a gauche et a droite de la feuille par le filet, le cadre et la marge en plus. */
    fun insetX(compact: Boolean): Int = maxOf(if (compact) miniBarDp else barDp, 2 * borderDp) + 2 * paddingExtraDp

    /** Place prise en haut et en bas de la feuille. */
    fun insetY(): Int = 2 * borderDp + topRuleHeightDp() + 2 * paddingExtraDp

    /**
     * Place prise a gauche et a droite en plus (ou en moins, si negative) de celle du carnet, la reference des paliers
     * de taille des widgets : ils ont ete regles sur le carnet, et un style qui prend plus de place en perd d'autant.
     */
    fun lossX(): Int = insetX(compact = false) - BASE_BAR_DP

    /** Place prise en haut et en bas en plus de celle du carnet, qui n'en prend aucune. */
    fun lossY(): Int = insetY()

    /**
     * Le rayon des coins pour une feuille de `widthDp` sur `heightDp` : jamais plus du tiers du petit cote, pour
     * qu'une vignette ne devienne pas un disque (le rayon du carnet, 16 dp, tient des 54 dp de cote).
     */
    fun cornerFor(widthDp: Float, heightDp: Float): Int =
        minOf(cornerDp, (minOf(widthDp, heightDp) * MAX_CORNER_SHARE).toInt()).coerceAtLeast(0)

    companion object {
        const val DOUBLE_GAP_DP = 2
        const val DOUBLE_THIN_DP = 1

        /** Le filet de marge du carnet, dont les paliers de taille des widgets sont partis. */
        const val BASE_BAR_DP = 4
        private const val MAX_CORNER_SHARE = 0.3f
    }
}

/** Un filet entre deux sections : son epaisseur et sa couleur. Sans couleur : un simple intervalle, pas de trait. */
class RuleShape(val thicknessDp: Int, val role: WidgetRole?)

/** La courbe de 24 heures : sa couleur, son epaisseur, son ombre sous la courbe, ses points, sa grille. */
class ChartShape(
    val lineRole: WidgetRole,
    val strokeDp: Float,
    /** Opacite (0 a 255) du haut de l'ombre sous la courbe ; 0 : pas d'ombre. */
    val shadeAlpha: Int,
    /** Un point rond a chaque heure connue. */
    val markers: Boolean,
    /** Des reperes horizontaux discrets, derriere la courbe. */
    val grid: Boolean,
)

/**
 * La largeur moyenne des signes de la police d'un style, en em, pour la vignette (voir `MiniLayout`). Mieux
 * vaut les surestimer : un texte qui tient avec de la marge n'est jamais coupe.
 */
class FitMetrics(val digitEm: Float, val degreeEm: Float, val nameEm: Float, val modelEm: Float)

enum class WidgetStyle(
    /** La cle de la direction visuelle, celle que la page envoie et que `WidgetLookData` connait. */
    val key: String,
    val frame: FrameShape,
    val faces: Faces,
    val rule: RuleShape,
    val chart: ChartShape,
    val metrics: FitMetrics,
    /** Titres et nom du lieu en capitales (les styles doux et lisible n'en font pas). */
    val upperCaps: Boolean,
    /** Le rayon du fond qui met aujourd'hui en relief. */
    val chipCornerDp: Int,
    /** La ligne « AROME prevoit » dans une pastille (le style doux). */
    val pill: Boolean,
) {
    /** Le carnet : la feuille de papier, le filet rouge de la marge. C'est l'aspect d'origine des widgets. */
    CARNET(
        "carnet",
        FrameShape(cornerDp = 16, barDp = 4, miniBarDp = 3),
        Faces(body = null, figure = null, caps = null),
        RuleShape(1, WidgetRole.LINE),
        ChartShape(WidgetRole.INK, 2f, shadeAlpha = 0x4D, markers = false, grid = false),
        FitMetrics(digitEm = 0.56f, degreeEm = 0.40f, nameEm = 0.66f, modelEm = 0.68f),
        upperCaps = true,
        chipCornerDp = 8,
        pill = false,
    ),

    /** La console : une tuile a cadre fin, chiffres a chasse fixe, filet ambre en haut, courbe ambre. */
    CONSOLE(
        "console",
        FrameShape(cornerDp = 4, borderDp = 1, borderRole = WidgetRole.LINE, topRuleDp = 2, topRuleRole = WidgetRole.MARGIN),
        Faces(body = null, figure = "monospace", caps = "sans-serif-condensed"),
        RuleShape(1, WidgetRole.LINE),
        ChartShape(WidgetRole.MARGIN, 1.5f, shadeAlpha = 0x26, markers = false, grid = true),
        FitMetrics(digitEm = 0.62f, degreeEm = 0.62f, nameEm = 0.66f, modelEm = 0.68f),
        upperCaps = true,
        chipCornerDp = 2,
        pill = false,
    ),

    /** La gazette : angles droits, double filet noir en haut, texte a empattements, un seul rouge. */
    GAZETTE(
        "gazette",
        FrameShape(cornerDp = 0, topRuleDp = 3, topRuleRole = WidgetRole.INK, doubleTopRule = true),
        Faces(body = "serif", figure = "serif", caps = "sans-serif-condensed"),
        RuleShape(1, WidgetRole.INK),
        ChartShape(WidgetRole.INK, 1.5f, shadeAlpha = 0, markers = false, grid = false),
        FitMetrics(digitEm = 0.60f, degreeEm = 0.42f, nameEm = 0.66f, modelEm = 0.74f),
        upperCaps = true,
        chipCornerDp = 0,
        pill = false,
    ),

    /** Le ciel : grands coins doux, temperature fine, pastille, aucun filet (de l'air a la place). */
    CIEL(
        "ciel",
        FrameShape(cornerDp = 28, paddingExtraDp = 4),
        Faces(body = null, figure = "sans-serif-light", caps = null),
        RuleShape(0, null),
        ChartShape(WidgetRole.MARGIN, 3f, shadeAlpha = 0x66, markers = false, grid = false),
        FitMetrics(digitEm = 0.56f, degreeEm = 0.40f, nameEm = 0.66f, modelEm = 0.68f),
        upperCaps = false,
        chipCornerDp = 14,
        pill = true,
    ),

    /** Le lisible : un cadre noir epais, texte plus gras, filets epais, points sur la courbe. */
    LISIBLE(
        "lisible",
        FrameShape(cornerDp = 10, borderDp = 3, borderRole = WidgetRole.INK),
        Faces(body = "sans-serif-medium", figure = "sans-serif-medium", caps = "sans-serif-medium"),
        RuleShape(2, WidgetRole.INK),
        ChartShape(WidgetRole.INK, 3f, shadeAlpha = 0x1A, markers = true, grid = false),
        FitMetrics(digitEm = 0.58f, degreeEm = 0.42f, nameEm = 0.70f, modelEm = 0.72f),
        upperCaps = false,
        chipCornerDp = 6,
        pill = false,
    );

    companion object {
        /** Le style d'une cle envoyee par la page ; absente ou inconnue : le carnet, l'aspect d'origine. */
        fun of(key: String?): WidgetStyle = values().firstOrNull { it.key == key } ?: CARNET
    }
}

/** Le theme tel que le regle l'application (`auto`, `light`, `dark`), envoye tel quel par la page. */
enum class AppTheme(val key: String) {
    AUTO("auto"),
    LIGHT("light"),
    DARK("dark");

    companion object {
        fun of(key: String?): AppTheme = values().firstOrNull { it.key == key } ?: AUTO
    }
}

/** Le style et le theme de l'application, tels que la page les a dits en dernier. */
data class AppLook(val style: WidgetStyle = WidgetStyle.CARNET, val theme: AppTheme = AppTheme.AUTO) {
    companion object {
        fun parse(direction: String?, theme: String?): AppLook = AppLook(WidgetStyle.of(direction), AppTheme.of(theme))
    }
}

/** Clair ou sombre pour un widget : suit le telephone (clair le jour, sombre la nuit), ou toujours clair, ou toujours sombre. */
enum class WidgetMode {
    FOLLOW_PHONE,
    LIGHT,
    DARK;

    /** Sombre maintenant ? `night` : le telephone est en mode sombre. */
    fun isDark(night: Boolean): Boolean = this == DARK || (this == FOLLOW_PHONE && night)
}

/**
 * Le mode d'un widget : son choix propre s'il en a un (clair ou sombre), sinon celui de l'application (« comme
 * l'application »). L'application en theme automatique suit le telephone, et le telephone change de mode page
 * fermee : le widget le suit donc lui aussi, a chaque dessin.
 */
fun modeOf(choice: WidgetTheme, app: AppTheme): WidgetMode =
    when (choice) {
        WidgetTheme.LIGHT -> WidgetMode.LIGHT
        WidgetTheme.DARK -> WidgetMode.DARK
        WidgetTheme.AUTO ->
            when (app) {
                AppTheme.AUTO -> WidgetMode.FOLLOW_PHONE
                AppTheme.LIGHT -> WidgetMode.LIGHT
                AppTheme.DARK -> WidgetMode.DARK
            }
    }

/** Les couleurs (ARGB) du style dans un mode, dans l'ordre de `WidgetRole` : celles du fichier genere WidgetLookData.kt. */
fun WidgetStyle.colors(dark: Boolean): IntArray = WidgetLookData.colors(key, dark) ?: error("pas de couleurs pour le style $key")
