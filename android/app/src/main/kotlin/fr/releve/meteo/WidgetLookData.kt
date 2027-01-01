package fr.releve.meteo

/*
 * FICHIER GENERE : ne pas le modifier a la main. Les couleurs des widgets pour chaque style visuel, lues dans
 * src/ui/styles/tokens.css et directions.css par src/ui/styles/widgetLooks.ts. Pour le regenerer apres un
 * changement de jeton :
 *   UPDATE_WIDGET_LOOKS=1 npx vitest run tests/widgetLooks.test.ts
 */
internal object WidgetLookData {
    /** Les roles de couleur, dans l'ordre des tableaux ci-dessous. */
    val ROLES: List<String> = listOf("paper", "panel", "line", "ink", "faint", "margin", "alert", "rain", "sun", "moon", "cloud", "cloudDark", "drop", "flake", "bolt")

    /** Les couleurs (ARGB) d'un style dans un mode, ou null pour un style inconnu. */
    fun colors(style: String, dark: Boolean): IntArray? =
        when (style) {
            "carnet" -> if (dark) CARNET_DARK else CARNET_LIGHT
            "console" -> if (dark) CONSOLE_DARK else CONSOLE_LIGHT
            "gazette" -> if (dark) GAZETTE_DARK else GAZETTE_LIGHT
            "ciel" -> if (dark) CIEL_DARK else CIEL_LIGHT
            "lisible" -> if (dark) LISIBLE_DARK else LISIBLE_LIGHT
            else -> null
        }

    private val CARNET_LIGHT =
        intArrayOf(
            0xFFF2EDE2.toInt(), // paper #f2ede2
            0xFFE8E0CE.toInt(), // panel #e8e0ce
            0xFFD3CAB5.toInt(), // line #d3cab5
            0xFF1C2733.toInt(), // ink #1c2733
            0xFF5B6570.toInt(), // faint #5b6570
            0xFFAC4336.toInt(), // margin #ac4336
            0xFFAC4336.toInt(), // alert #ac4336
            0xFF2F5D8A.toInt(), // rain #2f5d8a
            0xFFEEB534.toInt(), // sun #eeb534
            0xFFE6DCC0.toInt(), // moon #e6dcc0
            0xFFFBF8F1.toInt(), // cloud #fbf8f1
            0xFFC9C0AE.toInt(), // cloudDark #c9c0ae
            0xFF2F7EC2.toInt(), // drop #2f7ec2
            0xFF4F8FC4.toInt(), // flake #4f8fc4
            0xFFF2C230.toInt(), // bolt #f2c230
        )

    private val CARNET_DARK =
        intArrayOf(
            0xFF131920.toInt(), // paper #131920
            0xFF1D2630.toInt(), // panel #1d2630
            0xFF2B3642.toInt(), // line #2b3642
            0xFFE8E1D2.toInt(), // ink #e8e1d2
            0xFFA39A8B.toInt(), // faint #a39a8b
            0xFFE0715F.toInt(), // margin #e0715f
            0xFFE0715F.toInt(), // alert #e0715f
            0xFF8DB4DB.toInt(), // rain #8db4db
            0xFFF2C04A.toInt(), // sun #f2c04a
            0xFFE8DFC6.toInt(), // moon #e8dfc6
            0xFF2A3440.toInt(), // cloud #2a3440
            0xFF4A5563.toInt(), // cloudDark #4a5563
            0xFF6DB2EC.toInt(), // drop #6db2ec
            0xFFB9D8F2.toInt(), // flake #b9d8f2
            0xFFF5CF4A.toInt(), // bolt #f5cf4a
        )

    private val CONSOLE_LIGHT =
        intArrayOf(
            0xFFECEFF3.toInt(), // paper #eceff3
            0xFFFFFFFF.toInt(), // panel #ffffff
            0xFFC3CCD8.toInt(), // line #c3ccd8
            0xFF0F141B.toInt(), // ink #0f141b
            0xFF465468.toInt(), // faint #465468
            0xFF8F4D00.toInt(), // margin #8f4d00
            0xFFB3261E.toInt(), // alert #b3261e
            0xFF005B8F.toInt(), // rain #005b8f
            0xFFF0A500.toInt(), // sun #f0a500
            0xFFD3D9E2.toInt(), // moon #d3d9e2
            0xFFFFFFFF.toInt(), // cloud #ffffff
            0xFFB7C1CF.toInt(), // cloudDark #b7c1cf
            0xFF2B78B8.toInt(), // drop #2b78b8
            0xFF5A94C8.toInt(), // flake #5a94c8
            0xFFEEBF2B.toInt(), // bolt #eebf2b
        )

    private val CONSOLE_DARK =
        intArrayOf(
            0xFF0D1117.toInt(), // paper #0d1117
            0xFF131922.toInt(), // panel #131922
            0xFF2A3442.toInt(), // line #2a3442
            0xFFDDE4EE.toInt(), // ink #dde4ee
            0xFF95A1B3.toInt(), // faint #95a1b3
            0xFFFFB02E.toInt(), // margin #ffb02e
            0xFFFF7066.toInt(), // alert #ff7066
            0xFF5FB0F0.toInt(), // rain #5fb0f0
            0xFFFFC94D.toInt(), // sun #ffc94d
            0xFFDDE4EE.toInt(), // moon #dde4ee
            0xFF1A222D.toInt(), // cloud #1a222d
            0xFF3A4658.toInt(), // cloudDark #3a4658
            0xFF5FB0F0.toInt(), // drop #5fb0f0
            0xFFB6D6F2.toInt(), // flake #b6d6f2
            0xFFFFD24D.toInt(), // bolt #ffd24d
        )

    private val GAZETTE_LIGHT =
        intArrayOf(
            0xFFFFFFFF.toInt(), // paper #ffffff
            0xFFF1EFE9.toInt(), // panel #f1efe9
            0xFFC9C9C9.toInt(), // line #c9c9c9
            0xFF121212.toInt(), // ink #121212
            0xFF525252.toInt(), // faint #525252
            0xFFC8102E.toInt(), // margin #c8102e
            0xFFB00C26.toInt(), // alert #b00c26
            0xFF121212.toInt(), // rain #121212
            0xFF121212.toInt(), // sun #121212
            0xFFD6D6D6.toInt(), // moon #d6d6d6
            0xFFFFFFFF.toInt(), // cloud #ffffff
            0xFF9A9A9A.toInt(), // cloudDark #9a9a9a
            0xFF121212.toInt(), // drop #121212
            0xFF525252.toInt(), // flake #525252
            0xFF121212.toInt(), // bolt #121212
        )

    private val GAZETTE_DARK =
        intArrayOf(
            0xFF141414.toInt(), // paper #141414
            0xFF0C0C0C.toInt(), // panel #0c0c0c
            0xFF4C4C4C.toInt(), // line #4c4c4c
            0xFFF4F2ED.toInt(), // ink #f4f2ed
            0xFFB9B6AE.toInt(), // faint #b9b6ae
            0xFFFF6A7D.toInt(), // margin #ff6a7d
            0xFFFF7B8A.toInt(), // alert #ff7b8a
            0xFFF4F2ED.toInt(), // rain #f4f2ed
            0xFFF4F2ED.toInt(), // sun #f4f2ed
            0xFFD9D6CF.toInt(), // moon #d9d6cf
            0xFF141414.toInt(), // cloud #141414
            0xFF5E5C57.toInt(), // cloudDark #5e5c57
            0xFFF4F2ED.toInt(), // drop #f4f2ed
            0xFFB9B6AE.toInt(), // flake #b9b6ae
            0xFFF4F2ED.toInt(), // bolt #f4f2ed
        )

    private val CIEL_LIGHT =
        intArrayOf(
            0xFFE7EEFA.toInt(), // paper #e7eefa
            0xFFFFFFFF.toInt(), // panel #ffffff
            0xFFC5D2EA.toInt(), // line #c5d2ea
            0xFF0F1F3A.toInt(), // ink #0f1f3a
            0xFF4A5C7A.toInt(), // faint #4a5c7a
            0xFF1F5FE0.toInt(), // margin #1f5fe0
            0xFFB3261E.toInt(), // alert #b3261e
            0xFF005B8F.toInt(), // rain #005b8f
            0xFFFFC23D.toInt(), // sun #ffc23d
            0xFFDBE6F8.toInt(), // moon #dbe6f8
            0xFFFFFFFF.toInt(), // cloud #ffffff
            0xFFC5D4EC.toInt(), // cloudDark #c5d4ec
            0xFF2F7EC2.toInt(), // drop #2f7ec2
            0xFF6EA6E0.toInt(), // flake #6ea6e0
            0xFFFFC23D.toInt(), // bolt #ffc23d
        )

    private val CIEL_DARK =
        intArrayOf(
            0xFF0B1630.toInt(), // paper #0b1630
            0xFF15264A.toInt(), // panel #15264a
            0xFF2D4374.toInt(), // line #2d4374
            0xFFEAF1FC.toInt(), // ink #eaf1fc
            0xFFA9B9D6.toInt(), // faint #a9b9d6
            0xFF8FB3FF.toInt(), // margin #8fb3ff
            0xFFFF8478.toInt(), // alert #ff8478
            0xFF6DB2EC.toInt(), // rain #6db2ec
            0xFFFFC94D.toInt(), // sun #ffc94d
            0xFFE6EEFC.toInt(), // moon #e6eefc
            0xFF2A4270.toInt(), // cloud #2a4270
            0xFF4A6296.toInt(), // cloudDark #4a6296
            0xFF6DB2EC.toInt(), // drop #6db2ec
            0xFFB9D8F2.toInt(), // flake #b9d8f2
            0xFFFFD55A.toInt(), // bolt #ffd55a
        )

    private val LISIBLE_LIGHT =
        intArrayOf(
            0xFFFFFFFF.toInt(), // paper #ffffff
            0xFFF0F0F0.toInt(), // panel #f0f0f0
            0xFF000000.toInt(), // line #000000
            0xFF000000.toInt(), // ink #000000
            0xFF3A3A3A.toInt(), // faint #3a3a3a
            0xFF0A3FA8.toInt(), // margin #0a3fa8
            0xFFA30000.toInt(), // alert #a30000
            0xFF005B8F.toInt(), // rain #005b8f
            0xFFFFC400.toInt(), // sun #ffc400
            0xFFE0E0E0.toInt(), // moon #e0e0e0
            0xFFFFFFFF.toInt(), // cloud #ffffff
            0xFFB0B0B0.toInt(), // cloudDark #b0b0b0
            0xFF0059A8.toInt(), // drop #0059a8
            0xFF3D82C4.toInt(), // flake #3d82c4
            0xFFFFC400.toInt(), // bolt #ffc400
        )

    private val LISIBLE_DARK =
        intArrayOf(
            0xFF000000.toInt(), // paper #000000
            0xFF1A1A1A.toInt(), // panel #1a1a1a
            0xFFFFFFFF.toInt(), // line #ffffff
            0xFFFFFFFF.toInt(), // ink #ffffff
            0xFFD4D4D4.toInt(), // faint #d4d4d4
            0xFF8FB6FF.toInt(), // margin #8fb6ff
            0xFFFF8A80.toInt(), // alert #ff8a80
            0xFF66B8FF.toInt(), // rain #66b8ff
            0xFFFFD633.toInt(), // sun #ffd633
            0xFFECECEC.toInt(), // moon #ececec
            0xFF1F1F1F.toInt(), // cloud #1f1f1f
            0xFF5A5A5A.toInt(), // cloudDark #5a5a5a
            0xFF66B8FF.toInt(), // drop #66b8ff
            0xFFCDE6FF.toInt(), // flake #cde6ff
            0xFFFFD633.toInt(), // bolt #ffd633
        )
}
