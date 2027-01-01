package fr.releve.meteo

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.DashPathEffect
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max

/*
 * La courbe de 24 heures du grand widget : la temperature du modele retenu heure par heure, la
 * pluie en barres, et au-dessus une bande par modele. Le changement de modele se voit donc sur la
 * courbe elle-meme (regle 6 : jamais de raccord lisse en silence). Le calcul (ChartModel) est du
 * Kotlin pur, teste cote JVM ; le dessin (WidgetChartRenderer) n'ecrit que dans un bitmap.
 */

/** Une suite d'heures consecutives portee par le meme modele : indices `from` a `to` inclus. */
class ChartRun(val model: String, val from: Int, val to: Int)

class ChartModel(
    val temps: List<Double?>,
    val rain: List<Double?>,
    val hourLabels: List<String>,
    val min: Double,
    val max: Double,
    val maxRain: Double,
    val runs: List<ChartRun>,
)

object WidgetChartMath {
    /** Moins de trois temperatures connues : pas de courbe, plutot qu'un trait qui ne dit rien. */
    private const val MIN_KNOWN = 3

    /** Etendue minimale de l'axe, degres : une journee plate ne devient pas une montagne. */
    private const val MIN_SPAN = 4.0

    /** Pluie a partir de laquelle les barres atteignent leur hauteur maximale, mm par heure. */
    private const val RAIN_FULL_SCALE = 2.0

    fun build(track: List<WidgetTrackPoint>): ChartModel? {
        val temps = track.map { it.temperature }
        val known = temps.filterNotNull()
        if (known.size < MIN_KNOWN) return null
        var low = floor(known.min())
        var high = ceil(known.max())
        if (high - low < MIN_SPAN) {
            val middle = (low + high) / 2
            low = middle - MIN_SPAN / 2
            high = middle + MIN_SPAN / 2
        }
        val runs = mutableListOf<ChartRun>()
        track.forEachIndexed { index, point ->
            val last = runs.lastOrNull()
            if (last != null && last.model == point.model) {
                runs[runs.lastIndex] = ChartRun(last.model, last.from, index)
            } else {
                runs += ChartRun(point.model, index, index)
            }
        }
        val rain = track.map { it.precipitation }
        return ChartModel(
            temps = temps,
            rain = rain,
            hourLabels = track.map { WidgetFormat.hourLabel(it.time) },
            min = low,
            max = high,
            maxRain = max(RAIN_FULL_SCALE, rain.filterNotNull().maxOrNull() ?: 0.0),
            runs = runs,
        )
    }

    /** « 24 H : AROME puis ICON-EU », ou « 24 H : AROME » avec un seul modele. */
    fun caption(runs: List<ChartRun>): String {
        val names = runs.map { WidgetFormat.modelLabel(it.model) }.distinct()
        return "24 H : " + names.joinToString(" puis ")
    }
}

/**
 * Couleurs (ARVB resolues) et forme du dessin, calculees pour le style et le mode jour ou nuit : le trait de la
 * courbe (`curve`, de la couleur que le style lui donne), les textes, la pluie, les reperes (`line`), la police
 * systeme des chiffres (`family`, null : celle du telephone) et la forme de la courbe (`shape`).
 */
class ChartColors(
    val ink: Int,
    val faint: Int,
    val rain: Int,
    val line: Int,
    val curve: Int,
    val bands: IntArray,
    val shape: ChartShape,
    val family: String?,
)

object WidgetChartRenderer {
    /**
     * Les trois couleurs qui se relaient d'un modele a l'autre sur la bande du haut : le changement de modele se voit
     * par le changement de couleur, pas par une couleur propre a chaque modele. Les memes pour tous les styles.
     */
    private val BAND_COLORS = intArrayOf(0xFF7AA2C8.toInt(), 0xFFC9A46A.toInt(), 0xFF8FB98A.toInt())

    /** Rayon des points d'heure du style qui en met (le lisible), en dp. */
    private const val MARKER_RADIUS_DP = 2f

    fun colorsFor(style: WidgetStyle, dark: Boolean): ChartColors {
        val colors = style.colors(dark)
        fun of(role: WidgetRole): Int = colors[role.ordinal]
        return ChartColors(
            ink = of(WidgetRole.INK),
            faint = of(WidgetRole.FAINT),
            rain = of(WidgetRole.RAIN),
            line = of(WidgetRole.LINE),
            curve = of(style.chart.lineRole),
            bands = BAND_COLORS,
            shape = style.chart,
            family = style.faces.family(Face.FIGURE),
        )
    }

    fun render(m: ChartModel, widthPx: Int, heightPx: Int, density: Float, c: ChartColors): Bitmap {
        val bitmap = Bitmap.createBitmap(widthPx.coerceAtLeast(1), heightPx.coerceAtLeast(1), Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val w = widthPx.toFloat()
        val h = heightPx.toFloat()
        val pad = 6f * density
        val n = m.temps.size
        fun x(i: Int): Float = if (n <= 1) w / 2 else pad + i * (w - 2 * pad) / (n - 1)

        // La bande des modeles, en haut : un segment par modele, un petit ecart entre deux.
        val bandH = 6f * density
        val gap = 1.5f * density
        val band = Paint(Paint.ANTI_ALIAS_FLAG)
        m.runs.forEachIndexed { index, run ->
            band.color = c.bands[index % c.bands.size]
            val left = if (run.from == 0) 0f else (x(run.from - 1) + x(run.from)) / 2 + gap
            val right = if (run.to == n - 1) w else (x(run.to) + x(run.to + 1)) / 2 - gap
            canvas.drawRoundRect(RectF(left, 0f, right, bandH), bandH / 2, bandH / 2, band)
        }

        val top = bandH + 16f * density
        val bottom = h - 14f * density
        val plot = bottom - top
        fun y(t: Double): Float = bottom - ((t - m.min) / (m.max - m.min)).toFloat() * plot

        // Les reperes de la console : trois traits pointilles discrets derriere la courbe (en haut, au milieu, en bas).
        if (c.shape.grid) {
            val grid =
                Paint(Paint.ANTI_ALIAS_FLAG).apply {
                    style = Paint.Style.STROKE
                    strokeWidth = density
                    color = c.line
                    pathEffect = DashPathEffect(floatArrayOf(2f * density, 3f * density), 0f)
                }
            for (fraction in floatArrayOf(0f, 0.5f, 1f)) {
                val gy = top + fraction * plot
                canvas.drawLine(pad, gy, w - pad, gy, grid)
            }
        }

        // La pluie : des barres au pied de la courbe ; une heure sans valeur n'en dessine pas.
        val bars = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = c.rain }
        m.rain.forEachIndexed { i, mm ->
            if (mm != null && mm > 0.0) {
                val barH = (mm / m.maxRain).toFloat().coerceAtMost(1f) * plot * 0.4f
                canvas.drawRoundRect(RectF(x(i) - 2f * density, bottom - barH, x(i) + 2f * density, bottom), density, density, bars)
            }
        }

        // La courbe : lissee entre deux heures connues, interrompue devant une heure sans valeur.
        val line = Path()
        val fill = Path()
        var open = false
        var firstX = 0f
        var prevX = 0f
        var prevY = 0f
        m.temps.forEachIndexed { i, t ->
            if (t == null) {
                if (open) {
                    fill.lineTo(prevX, bottom)
                    fill.lineTo(firstX, bottom)
                    fill.close()
                }
                open = false
                return@forEachIndexed
            }
            val px = x(i)
            val py = y(t)
            if (!open) {
                line.moveTo(px, py)
                fill.moveTo(px, bottom)
                fill.lineTo(px, py)
                firstX = px
                open = true
            } else {
                val cx = (prevX + px) / 2
                line.cubicTo(cx, prevY, cx, py, px, py)
                fill.cubicTo(cx, prevY, cx, py, px, py)
            }
            prevX = px
            prevY = py
        }
        if (open) {
            fill.lineTo(prevX, bottom)
            fill.lineTo(firstX, bottom)
            fill.close()
        }
        // L'ombre sous la courbe, de la couleur de la courbe ; un style sans ombre (la gazette) n'en dessine pas.
        if (c.shape.shadeAlpha > 0) {
            val shade = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                shader = LinearGradient(0f, top, 0f, bottom, (c.curve and 0x00FFFFFF) or (c.shape.shadeAlpha shl 24), c.curve and 0x00FFFFFF, Shader.TileMode.CLAMP)
            }
            canvas.drawPath(fill, shade)
        }
        val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = c.shape.strokeDp * density
            strokeCap = Paint.Cap.ROUND
            strokeJoin = Paint.Join.ROUND
            color = c.curve
        }
        canvas.drawPath(line, stroke)
        // Un point a chaque heure connue (le lisible) : on compte les heures sur la courbe.
        if (c.shape.markers) {
            val dot = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = c.curve }
            m.temps.forEachIndexed { i, t -> if (t != null) canvas.drawCircle(x(i), y(t), MARKER_RADIUS_DP * density, dot) }
        }

        // Les extremes, ecrits : le plus chaud au-dessus de son point, le plus froid juste au-dessus du sien.
        val known = m.temps.mapIndexedNotNull { i, t -> if (t == null) null else i to t }
        val hottest = known.maxByOrNull { it.second }
        val coldest = known.minByOrNull { it.second }
        val label = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textSize = 10f * density
            textAlign = Paint.Align.CENTER
        }
        // La police systeme des chiffres du style (console : chasse fixe ; gazette : empattements) ; sans famille, celle
        // du telephone, epaissie a la main pour le gras.
        fun ink(color: Int, bold: Boolean) {
            label.color = color
            if (c.family != null) {
                label.typeface = Typeface.create(c.family, if (bold) Typeface.BOLD else Typeface.NORMAL)
                label.isFakeBoldText = false
            } else {
                label.isFakeBoldText = bold
            }
        }
        if (hottest != null) {
            ink(c.ink, bold = true)
            canvas.drawText(WidgetFormat.degrees(hottest.second), x(hottest.first).coerceIn(14f * density, w - 14f * density), y(hottest.second) - 5f * density, label)
        }
        if (coldest != null && coldest.first != hottest?.first && coldest.second < (hottest?.second ?: coldest.second)) {
            ink(c.faint, bold = false)
            canvas.drawText(WidgetFormat.degrees(coldest.second), x(coldest.first).coerceIn(14f * density, w - 14f * density), y(coldest.second) - 5f * density, label)
        }

        // Le point de depart (maintenant) et les heures, de six en six.
        canvas.drawCircle(x(0), m.temps.firstOrNull()?.let { y(it) } ?: bottom, 3f * density, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = c.curve })
        ink(c.faint, bold = false)
        for (i in 0 until n step 6) {
            canvas.drawText(m.hourLabels[i], x(i).coerceIn(10f * density, w - 10f * density), h - 2f * density, label)
        }
        return bitmap
    }
}
