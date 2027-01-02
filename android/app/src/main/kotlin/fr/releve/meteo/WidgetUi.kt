package fr.releve.meteo

import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.ColorFilter
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.LocalSize
import android.content.Context
import android.content.res.Configuration
import androidx.glance.GlanceId
import androidx.glance.action.ActionParameters
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.glance.appwidget.action.ActionCallback
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.cornerRadius
import androidx.glance.background
import androidx.glance.color.ColorProvider
import androidx.glance.layout.Alignment
import androidx.glance.layout.ContentScale
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.ColumnScope
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxHeight
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.semantics.contentDescription
import androidx.glance.semantics.semantics
import androidx.glance.text.FontFamily
import androidx.glance.text.FontStyle
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import java.util.Locale

/* Le type d'une couleur claire et sombre ; `androidx.glance.color.ColorProvider` en est la fabrique. */
typealias Ink = androidx.glance.unit.ColorProvider

/**
 * Les couleurs d'un widget pour un style et un mode : une encre par role (voir `WidgetRole`), lue dans les jetons
 * de la page (WidgetLookData.kt, genere). Le carnet clair garde les couleurs d'origine des widgets.
 */
class Palette(val style: WidgetStyle, private val inks: Array<Ink>) {
    fun of(role: WidgetRole): Ink = inks[role.ordinal]

    val paper: Ink = of(WidgetRole.PAPER)
    val ink: Ink = of(WidgetRole.INK)
    val faint: Ink = of(WidgetRole.FAINT)

    /** Le rouge de la marge du carnet, l'ambre de la console : la couleur d'accent du style. */
    val margin: Ink = of(WidgetRole.MARGIN)

    /** Une alerte en cours, ou un contenu ancien : lisible sur le papier, jamais l'accent decoratif. */
    val alert: Ink = of(WidgetRole.ALERT)
    val rain: Ink = of(WidgetRole.RAIN)

    /** Un fond un peu different du papier : la colonne d'aujourd'hui. */
    val panel: Ink = of(WidgetRole.PANEL)

    /** Les filets entre sections. */
    val line: Ink = of(WidgetRole.LINE)
}

/**
 * Les couleurs du style dans le mode : `FOLLOW_PHONE` donne clair le jour et sombre la nuit, comme le telephone
 * (Glance change de couleur tout seul a Android 12 et plus), `LIGHT` et `DARK` donnent toujours la meme.
 */
fun paletteOf(style: WidgetStyle, mode: WidgetMode): Palette {
    val light = style.colors(dark = false)
    val dark = style.colors(dark = true)
    val inks =
        Array<Ink>(WidgetRole.values().size) { index ->
            ColorProvider(
                day = Color(if (mode == WidgetMode.DARK) dark[index] else light[index]),
                night = Color(if (mode == WidgetMode.LIGHT) light[index] else dark[index]),
            )
        }
    return Palette(style, inks)
}

/** Le style du widget en cours de dessin : les textes y lisent leur famille de police sans qu'on la leur passe. */
val LocalWidgetStyle = staticCompositionLocalOf { WidgetStyle.CARNET }

/** Le texte de l'etat vide : rien n'est devine, on dit quoi faire. */
const val EMPTY_TEXT = "Ouvrez Relevé et ajoutez un lieu en favori."

/*
 * Glance ne garde que les 10 premiers enfants d'un Row, d'une Column ou d'une Box : les suivants
 * disparaissent sans erreur (c'est ainsi que la phrase « Sur 24 h » avait disparu). Chaque bloc
 * ci-dessous est donc UN enfant, et les conteneurs qui les assemblent restent sous cette limite.
 */
const val CHILD_LIMIT = 10

val COLUMN_GAP: Dp = 8.dp

/** La marge a gauche et a droite du contenu des petit et grand widgets (dp) ; la vignette a la sienne (`MiniLayout`). */
const val FRAME_PADDING_H_DP = 10

/**
 * La feuille du widget, habillee du style de l'application : papier, coins, et selon le style le filet rouge de la
 * marge (carnet), un cadre (console, lisible) ou un filet en haut (console, gazette). Un clic ouvre l'application
 * sur le lieu du widget (`link`), ou sans lieu quand il n'y en a pas. `compact` : la vignette, aux bords plus serres.
 *
 * Tout passe par le fond et les marges de deux colonnes emboitees, sans plus de niveaux que l'ancienne feuille
 * (RemoteViews limite la profondeur) : la colonne du dehors porte la couleur du bord (la marge, le cadre ou le papier)
 * et laisse voir cette couleur par sa marge ; celle du dedans porte le papier et le contenu.
 */
@Composable
fun WidgetFrame(
    link: String,
    p: Palette,
    compact: Boolean = false,
    horizontal: Dp = FRAME_PADDING_H_DP.dp,
    vertical: Dp = 6.dp,
    /** Ce que le lecteur d'ecran dit de la feuille entiere ; sans valeur, il lit les textes un a un. */
    description: String? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val context = LocalContext.current
    val intent =
        Intent(context, MainActivity::class.java).apply {
            if (link.isNotEmpty()) data = Uri.parse(WebAssets.APP_URL + link)
        }
    val style = p.style
    val frame = style.frame
    val size = LocalSize.current
    val corner = frame.cornerFor(size.width.value, size.height.value)
    val bar = if (compact) frame.miniBarDp else frame.barDp
    val border = frame.borderDp
    // La couleur qu'on voit autour du papier : la marge (carnet), le cadre, ou le papier lui-meme.
    val edge = if (border > 0) p.of(frame.borderRole) else if (bar > 0) p.of(frame.barRole) else p.paper
    var sheet = GlanceModifier.fillMaxSize().background(edge)
    if (corner > 0) sheet = sheet.cornerRadius(corner.dp)
    sheet = sheet.clickable(actionStartActivity(intent))
    if (description != null) sheet = sheet.semantics { contentDescription = description }
    sheet =
        when {
            border > 0 -> sheet.padding(border.dp)
            bar > 0 -> sheet.padding(start = bar.dp)
            else -> sheet
        }
    val extra = frame.paddingExtraDp.dp
    var inner = GlanceModifier.fillMaxSize().padding(horizontal = horizontal + extra, vertical = vertical + extra)
    if (border > 0 || bar > 0) inner = inner.background(p.paper)
    // Le papier d'un cadre suit le coin du cadre, moins son epaisseur (un anneau d'epaisseur egale) ; sous un filet en
    // haut il reste droit, pour que le filet le touche. Le coin de 4 dp de la console ne se voit pas a 1 dp pres.
    val innerCorner = corner - border
    if (border > 0 && innerCorner > 0 && frame.topRuleDp == 0) inner = inner.cornerRadius(innerCorner.dp)
    CompositionLocalProvider(LocalWidgetStyle provides style) {
        Column(modifier = sheet) {
            TopRule(p)
            Column(modifier = inner) {
                content()
            }
        }
    }
}

/** Le filet plein du haut (console : ambre ; gazette : double filet noir), ou rien. Un seul enfant pour la feuille. */
@Composable
private fun TopRule(p: Palette) {
    val frame = p.style.frame
    if (frame.topRuleDp == 0) return
    val color = p.of(frame.topRuleRole)
    if (frame.doubleTopRule) {
        Column(modifier = GlanceModifier.fillMaxWidth()) {
            Box(modifier = GlanceModifier.fillMaxWidth().height(frame.topRuleDp.dp).background(color)) {}
            Spacer(GlanceModifier.height(FrameShape.DOUBLE_GAP_DP.dp))
            Box(modifier = GlanceModifier.fillMaxWidth().height(FrameShape.DOUBLE_THIN_DP.dp).background(color)) {}
        }
    } else {
        Box(modifier = GlanceModifier.fillMaxWidth().height(frame.topRuleDp.dp).background(color)) {}
    }
}

/**
 * Un texte. Sa famille de police vient du style (`face` : le corps des phrases, les chiffres, les titres) ; les
 * styles sans police propre gardent celle du telephone. Glance n'accepte que les familles du systeme (voir `Faces`).
 */
@Composable
fun Label(
    text: String,
    size: TextUnit,
    color: Ink,
    bold: Boolean = false,
    italic: Boolean = false,
    maxLines: Int = 1,
    modifier: GlanceModifier = GlanceModifier,
    face: Face = Face.BODY,
) {
    val family = LocalWidgetStyle.current.faces.family(face)
    Text(
        text = text,
        modifier = modifier,
        style =
            TextStyle(
                color = color,
                fontSize = size,
                fontWeight = if (bold) FontWeight.Bold else FontWeight.Normal,
                fontStyle = if (italic) FontStyle.Italic else FontStyle.Normal,
                fontFamily = family?.let { FontFamily(it) },
            ),
        maxLines = maxLines,
    )
}

@Composable
fun SmallText(text: String, p: Palette, faint: Boolean = true, italic: Boolean = false) {
    Label(text, 11.sp, if (faint) p.faint else p.ink, italic = italic, maxLines = 3)
}

/**
 * Le pictogramme du temps, s'il y en a un : les memes dessins que la page, en couches teintees des couleurs du style
 * (voir `WidgetGlyphs`). Son nom est dit a l'oreille (lecteur d'ecran), les couches n'ont pas de nom.
 */
@Composable
fun WeatherIcon(icon: String?, label: String?, size: Dp, p: Palette) {
    val layers = WidgetGlyphs.layers(icon) ?: return
    val box = GlanceModifier.size(size)
    Box(modifier = if (label == null) box else box.semantics { contentDescription = label }) {
        layers.forEach { layer ->
            Image(
                provider = ImageProvider(layer.drawable),
                contentDescription = null,
                modifier = GlanceModifier.fillMaxSize(),
                colorFilter = ColorFilter.tint(p.of(layer.role)),
            )
        }
    }
}

/**
 * Le bulletin d'un lieu : le nom, la temperature en grand avec l'icone du temps, le nom du temps,
 * puis « AROME prévoit » et la confiance (provenance : une prevision, pas une mesure). Un contenu
 * ancien est grise. Un seul enfant pour le conteneur parent (voir CHILD_LIMIT).
 */
@Composable
fun PlaceBlock(
    shown: ShownPlace,
    nowMs: Long,
    p: Palette,
    /** La largeur dont dispose la rangee « temperature, icone » (dp) : le corps de la temperature s'y ajuste (`TemperatureFit`). */
    widthDp: Float,
    temperatureSize: TextUnit = 52.sp,
    iconSize: Dp = 30.dp,
    withLead: Boolean = true,
) {
    val stale = WidgetFormat.isStale(shown.generatedAtMs, nowMs)
    val now = shown.place.now
    val fontScale = LocalContext.current.resources.configuration.fontScale
    Column {
        Label(caps(shown.place.name, p), 10.sp, p.faint, bold = true, face = Face.CAPS)
        if (now == null) {
            SmallText("Pas de prévision pour cette heure.", p)
        } else {
            val temperature = WidgetFormat.degrees(now.temperature)
            val row =
                TemperatureFit.row(temperature, temperatureSize.value, widthDp, iconSize.value, WidgetGlyphs.has(now.icon), p.style.metrics, fontScale)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Label(temperature, row.sizeSp.sp, if (stale) p.faint else p.ink, face = Face.FIGURE)
                if (row.showIcon) {
                    Spacer(GlanceModifier.width(TemperatureFit.GAP_DP.dp))
                    WeatherIcon(now.icon, now.label, iconSize, p)
                }
            }
            now.label?.let { Label(it, 12.sp, p.ink) }
            if (withLead) {
                val lead = WidgetFormat.lead(now) + (WidgetFormat.confidence(now)?.let { " · $it" } ?: "")
                if (p.style.pill) {
                    // Le style doux : « AROME prevoit... » dans une pastille sur le fond en relief. Sa marge prend de la largeur,
                    // et la confiance est de la provenance : dans un widget etroit elle passe sur une troisieme ligne
                    // plutot que de finir en « confiance el... ».
                    Box(modifier = chip(p).padding(horizontal = 8.dp, vertical = 2.dp)) {
                        Label(lead, 10.sp, p.faint, italic = true, maxLines = 3)
                    }
                } else {
                    Label(lead, 10.sp, p.faint, italic = true, maxLines = 2)
                }
            }
        }
    }
}

/** Un texte en capitales quand le style en fait (carnet, console, gazette), tel quel sinon (ciel, lisible). */
private fun caps(text: String, p: Palette): String = if (p.style.upperCaps) text.uppercase(Locale.FRANCE) else text

/** Le fond en relief (aujourd'hui, la pastille) : le fond du panneau, aux coins du style (droits si le style n'en a pas). */
private fun chip(p: Palette): GlanceModifier {
    val background = GlanceModifier.background(p.panel)
    return if (p.style.chipCornerDp > 0) background.cornerRadius(p.style.chipCornerDp.dp) else background
}

/** Un appui sur la ligne de mise a jour recalcule les widgets tout de suite. */
class RefreshAction : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        WidgetScheduler.refreshNow(context)
    }
}

/** La date de mise a jour (« ↻ » : un appui la recalcule) ; un contenu ancien le dit, en couleur d'alerte, avec son age. */
@Composable
fun Freshness(shown: ShownPlace, nowMs: Long, p: Palette) {
    val stale = WidgetFormat.isStale(shown.generatedAtMs, nowMs)
    Label(
        "↻ " + WidgetFormat.freshness(shown.generatedAtMs, nowMs),
        10.sp,
        if (stale) p.alert else p.faint,
        bold = stale,
        maxLines = 2,
        modifier = GlanceModifier.fillMaxWidth().padding(vertical = 2.dp).clickable(actionRunCallback<RefreshAction>()),
    )
}

/** Un appui sur la note du pied : la suivante. */
class NextNoteAction : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        val appWidgetId = GlanceAppWidgetManager(context).getAppWidgetId(glanceId)
        val choice = WidgetConfig.load(context, appWidgetId)
        val count = pickPlace(WidgetStore.load(context), choice.placeId)?.place?.notes?.size ?: 0
        WidgetConfig.cycleNote(context, appWidgetId, count)
    }
}

/**
 * La ligne du pied. Un contenu ancien le dit d'abord (jamais une donnee ancienne presentee comme
 * actuelle) ; sinon la note la plus importante du lieu, que la page a choisie et dont elle dit la
 * source, et un appui passe a la suivante (« 2/5 ») ; sans note, l'heure de mise a jour. L'heure
 * reste toujours touchable pour recalculer. `compact` : une ligne etroite, version courte.
 */
@Composable
fun Footer(shown: ShownPlace, nowMs: Long, p: Palette, noteIndex: Int, compact: Boolean) {
    val note = noteAt(shown.place.notes, noteIndex)
    if (WidgetFormat.isStale(shown.generatedAtMs, nowMs) || note == null) {
        Freshness(shown, nowMs, p)
        return
    }
    val alert = note.level == "alert"
    Row(modifier = GlanceModifier.fillMaxWidth().padding(vertical = 2.dp), verticalAlignment = Alignment.CenterVertically) {
        Label(
            if (compact) note.short else note.text,
            10.sp,
            if (alert) p.alert else p.ink,
            bold = alert,
            maxLines = if (compact) 1 else 2,
            modifier = GlanceModifier.defaultWeight().clickable(actionRunCallback<NextNoteAction>()),
        )
        if (!compact && shown.place.notes.size > 1) {
            Label(
                "  ${Math.floorMod(noteIndex, shown.place.notes.size) + 1}/${shown.place.notes.size} ›",
                10.sp,
                p.faint,
                modifier = GlanceModifier.clickable(actionRunCallback<NextNoteAction>()),
            )
        }
        Label(
            "  ↻" + if (compact) "" else " ${WidgetFormat.clock(shown.generatedAtMs)}",
            10.sp,
            p.faint,
            modifier = GlanceModifier.clickable(actionRunCallback<RefreshAction>()),
        )
    }
}

/**
 * Un filet entre deux sections : un seul enfant pour le conteneur parent. Son epaisseur et sa couleur sont celles du
 * style ; un style sans filet (le ciel) garde l'intervalle, sans trait : de l'air a la place.
 */
@Composable
fun Divider(p: Palette) {
    Column(modifier = GlanceModifier.fillMaxWidth()) {
        Spacer(GlanceModifier.height(5.dp))
        RuleLine(p)
        Spacer(GlanceModifier.height(5.dp))
    }
}

/** Le trait d'un filet, ou rien si le style n'en dessine pas. */
@Composable
private fun RuleLine(p: Palette) {
    val rule = p.style.rule
    val role = rule.role ?: return
    if (rule.thicknessDp > 0) Box(modifier = GlanceModifier.fillMaxWidth().height(rule.thicknessDp.dp).background(p.of(role))) {}
}

/** Le titre d'une section, en petites capitales : dit ce que les chiffres en dessous annoncent. */
@Composable
fun SectionCaption(text: String, p: Palette) {
    Label(caps(text, p), 9.sp, p.faint, bold = true, face = Face.CAPS)
}

/** « Les 5 autres modèles s'écartent de 0,8 °C… » : le modele retenu n'est jamais dit seul quand il y a la place. */
@Composable
fun SpreadLine(shown: ShownPlace, p: Palette) {
    shown.place.now?.let { Label(WidgetFormat.spread(it), 10.sp, p.ink, maxLines = 4, modifier = GlanceModifier.padding(top = 6.dp)) }
}

/** Les heures a venir en liste, de trois en trois : un seul enfant pour le conteneur parent. Une valeur absente reste un tiret. */
@Composable
fun HoursList(hours: List<WidgetHour>, p: Palette, count: Int = 4, withRain: Boolean = true) {
    Column(modifier = GlanceModifier.fillMaxWidth()) {
        hours.filterIndexed { index, _ -> index % 3 == 2 }.take(count).forEach { hour ->
            Row(modifier = GlanceModifier.fillMaxWidth().padding(vertical = 1.dp)) {
                Label(WidgetFormat.hourLabel(hour.time), 11.sp, p.faint, modifier = GlanceModifier.width(30.dp), face = Face.FIGURE)
                Label(WidgetFormat.degrees(hour.temperature), 13.sp, p.ink, bold = true, modifier = GlanceModifier.width(36.dp), face = Face.FIGURE)
                if (withRain) {
                    val rain = WidgetFormat.rain(hour.precipitation)
                    val wet = rain != null && rain != "0"
                    Label(rain?.let { "$it mm" } ?: "–", 11.sp, if (wet) p.rain else p.faint, bold = wet, face = Face.FIGURE)
                }
            }
        }
    }
}

/** Les jours a venir en colonnes : le jour, l'icone du temps, le maximum, le minimum ; aujourd'hui en relief. */
@Composable
fun DaysStrip(days: List<WidgetForecastDay>, nowMs: Long, p: Palette) {
    Row(modifier = GlanceModifier.fillMaxWidth()) {
        days.forEachIndexed { index, day ->
            val today = index == 0 && WidgetFormat.dayName(day.date, nowMs) == "auj."
            val column = if (today) GlanceModifier.defaultWeight().then(chip(p)) else GlanceModifier.defaultWeight()
            Column(modifier = column.padding(vertical = 2.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Label(WidgetFormat.dayName(day.date, nowMs), 10.sp, if (today) p.ink else p.faint, bold = today)
                if (WidgetGlyphs.has(day.icon)) {
                    WeatherIcon(day.icon, day.label, 22.dp, p)
                } else {
                    Spacer(GlanceModifier.size(22.dp))
                }
                Label(WidgetFormat.degrees(day.tempMax), 13.sp, p.ink, bold = true, face = Face.FIGURE)
                Label(WidgetFormat.degrees(day.tempMin), 11.sp, p.faint, face = Face.FIGURE)
            }
        }
    }
}

/** Hauteur (dp) a partir de laquelle chaque widget ajoute un bloc : on empile des blocs, jamais du vide. */
object Tiers {
    /** Grand widget : 1 l'essentiel et les jours ; 2 + heures, ecart des modeles, vent ; 3 + courbe et statistiques ; 4 + « Sur 24 h ». */
    fun medium(heightDp: Float): Int =
        when {
            heightDp >= 340f -> 4
            heightDp >= 285f -> 3
            heightDp >= 215f -> 2
            else -> 1
        }

    /** Petit widget : 1 l'essentiel ; 2 + heures a venir ; 3 + jours a venir. */
    fun small(heightDp: Float): Int =
        when {
            heightDp >= 380f -> 3
            heightDp >= 230f -> 2
            else -> 1
        }
}

/** Une ligne « libelle ... valeur » sous un filet : un seul enfant. */
@Composable
private fun StatRow(label: String, value: String, p: Palette) {
    Column(modifier = GlanceModifier.fillMaxWidth()) {
        RuleLine(p)
        Row(modifier = GlanceModifier.fillMaxWidth().padding(vertical = 2.dp)) {
            Label(label, 10.sp, p.faint, modifier = GlanceModifier.defaultWeight())
            Label(value, 10.sp, p.ink, face = Face.FIGURE)
        }
    }
}

/** Vent, rafales, humidite, soleil : jusqu'a `rows` lignes, et seulement celles dont la valeur existe. */
@Composable
fun StatsList(now: WidgetNow?, sun: WidgetSun?, rows: Int, p: Palette) {
    val stats =
        listOfNotNull(
            WidgetFormat.kmh(now?.windSpeed)?.let { "Vent" to it },
            WidgetFormat.kmh(now?.windGust)?.let { "Rafales" to it },
            WidgetFormat.percent(now?.humidity)?.let { "Humidité" to it },
            WidgetFormat.sunSpan(sun)?.let { "Soleil" to it },
        ).take(rows)
    Column(modifier = GlanceModifier.fillMaxWidth()) {
        stats.forEach { (label, value) -> StatRow(label, value, p) }
    }
}

/** Le bloc « Sur 24 h » : etendue, pluie, rafales. */
@Composable
fun Sur24h(day: WidgetDay?, p: Palette) {
    val lines = day?.let { WidgetFormat.dayLines(it) }.orEmpty()
    if (lines.isEmpty()) return
    Column(modifier = GlanceModifier.fillMaxWidth()) {
        SectionCaption("Sur 24 h", p)
        lines.forEach { Label(it, 10.sp, p.ink) }
    }
}

/** Les jours a venir en liste (petit widget haut) : le jour, l'icone, le maximum, le minimum ; aujourd'hui en relief. */
@Composable
fun DaysList(days: List<WidgetForecastDay>, nowMs: Long, p: Palette, withMin: Boolean = true) {
    Column(modifier = GlanceModifier.fillMaxWidth()) {
        days.forEach { day ->
            val today = WidgetFormat.dayName(day.date, nowMs) == "auj."
            val row = if (today) GlanceModifier.fillMaxWidth().then(chip(p)) else GlanceModifier.fillMaxWidth()
            Row(modifier = row.padding(vertical = 1.dp, horizontal = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                Label(WidgetFormat.dayName(day.date, nowMs), 10.sp, if (today) p.ink else p.faint, bold = today, modifier = GlanceModifier.width(28.dp))
                if (WidgetGlyphs.has(day.icon)) {
                    WeatherIcon(day.icon, day.label, 18.dp, p)
                } else {
                    Spacer(GlanceModifier.size(18.dp))
                }
                Spacer(GlanceModifier.width(4.dp))
                Label(WidgetFormat.degrees(day.tempMax), 12.sp, p.ink, bold = true, modifier = GlanceModifier.width(28.dp), face = Face.FIGURE)
                if (withMin) Label(WidgetFormat.degrees(day.tempMin), 10.sp, p.faint, face = Face.FIGURE)
            }
        }
    }
}

/** La courbe de 24 h avec sa bande de modeles : la legende, puis l'image dessinee a la taille du bloc. Sans courbe possible, rien. */
@Composable
fun ChartBlock(place: WidgetPlace, widthDp: Float, heightDp: Float, view: WidgetView) {
    val model = remember(place.track) { WidgetChartMath.build(place.track) } ?: return
    val density = view.density
    val bitmap =
        remember(model, widthDp, heightDp, view.colors) {
            WidgetChartRenderer.render(model, (widthDp * density).toInt(), (heightDp * density).toInt(), density, view.colors)
        }
    Column(modifier = GlanceModifier.fillMaxWidth()) {
        SectionCaption(WidgetChartMath.caption(model.runs), view.p)
        Image(
            provider = ImageProvider(bitmap),
            contentDescription = "Température de l’heure en cours aux 24 heures suivantes, avec le modèle de chaque heure",
            modifier = GlanceModifier.fillMaxWidth().height(heightDp.dp),
            contentScale = ContentScale.FillBounds,
        )
    }
}

/**
 * Ce qu'un widget affiche, relu a chaque changement de `WidgetRevision`. Glance ne rappelle pas
 * `provideGlance` quand une session est deja ouverte : une valeur lue avant `provideContent`
 * resterait celle de l'ouverture (choix du lieu ou de l'apparence ignore, contenu ancien).
 */
class WidgetView(
    val shown: ShownPlace?,
    val nowMs: Long,
    val p: Palette,
    val noteIndex: Int,
    val colors: ChartColors,
    val density: Float,
)

@Composable
fun rememberWidgetView(context: Context, appWidgetId: Int): WidgetView {
    val revision by WidgetRevision.value.collectAsState()
    return remember(revision) {
        val choice = WidgetConfig.load(context, appWidgetId)
        // Le style et le theme de l'application, dits par la page (pont `setLook`), et le choix de clair ou sombre du widget.
        val look = WidgetLookStore.load(context)
        val mode = modeOf(choice.theme, look.theme)
        val night = (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
        WidgetView(
            shown = pickPlace(WidgetStore.load(context), choice.placeId),
            nowMs = System.currentTimeMillis(),
            p = paletteOf(look.style, mode),
            noteIndex = WidgetConfig.noteIndex(context, appWidgetId),
            colors = WidgetChartRenderer.colorsFor(look.style, mode.isDark(night)),
            density = context.resources.displayMetrics.density,
        )
    }
}
