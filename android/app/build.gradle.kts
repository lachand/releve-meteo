plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
}

android {
    namespace = "fr.releve.meteo"
    compileSdk = 36

    defaultConfig {
        applicationId = "fr.releve.meteo"
        minSdk = 26
        targetSdk = 36
        // Croissant a chaque build de la CI (numero d'execution) : un APK plus recent s'installe
        // toujours par-dessus le precedent, meme signe par la meme cle.
        val build = System.getenv("GITHUB_RUN_NUMBER")?.toIntOrNull() ?: 1
        versionCode = build
        versionName = "0.1.$build"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    buildFeatures {
        // BuildConfig.CHANNEL : le canal de distribution de la variante, dit a la page (AppVersion.kt).
        buildConfig = true
    }

    // Deux variantes du meme code, pour deux circuits de distribution. « direct » est l'APK publie sur
    // GitHub : l'application y propose ses mises a jour par un lien (src/domain/apkUpdate.ts). « play » est
    // le paquet de Google Play, qui met l'application a jour lui-meme : sa regle interdit a une application
    // de se mettre a jour par une autre voie, donc la page n'y propose jamais de fichier a telecharger.
    // Le canal est la variante elle-meme : un paquet « play » ne peut pas oublier de le dire.
    flavorDimensions += "channel"
    productFlavors {
        create("direct") {
            dimension = "channel"
            buildConfigField("String", "CHANNEL", "\"direct\"")
        }
        create("play") {
            dimension = "channel"
            buildConfigField("String", "CHANNEL", "\"play\"")
        }
    }

    signingConfigs {
        // Cle de debug du depot, publique par construction (mot de passe standard d'Android) : sans
        // elle, chaque build de la CI genere sa propre cle et Android refuse la mise a jour d'un
        // APK installe (« package en conflit avec un package existant »). Ce n'est pas une cle de
        // publication : celle du Play Store sera un secret hors du depot.
        getByName("debug") {
            storeFile = file("debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }

        // Cle d'envoi du Play Store : un secret, hors du depot. Google Play re-signe l'application avec sa propre
        // cle (Play App Signing) ; celle-ci ne sert qu'a prouver que l'envoi vient du proprietaire du compte. La CI
        // la decode d'un secret GitHub et la donne par l'environnement (PLAY_STORE.md) ; sur un poste, le
        // proprietaire fait de meme. Sans elle, le paquet de release reste non signe : jamais signe par la cle
        // de debug, que Google Play refuse.
        val uploadKeystore = System.getenv("RELEVE_UPLOAD_KEYSTORE")
        if (!uploadKeystore.isNullOrBlank()) {
            require(file(uploadKeystore).isFile) { "RELEVE_UPLOAD_KEYSTORE designe un fichier absent : $uploadKeystore" }
            create("upload") {
                storeFile = file(uploadKeystore)
                storePassword = requireNotNull(System.getenv("RELEVE_UPLOAD_STORE_PASSWORD")) { "RELEVE_UPLOAD_STORE_PASSWORD manque" }
                keyAlias = requireNotNull(System.getenv("RELEVE_UPLOAD_KEY_ALIAS")) { "RELEVE_UPLOAD_KEY_ALIAS manque" }
                keyPassword = requireNotNull(System.getenv("RELEVE_UPLOAD_KEY_PASSWORD")) { "RELEVE_UPLOAD_KEY_PASSWORD manque" }
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfigs.findByName("upload")?.let { signingConfig = it }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    sourceSets {
        // Le build web (npm run build) est embarque tel quel : l'application et widget.html.
        getByName("main").assets.srcDir(layout.buildDirectory.dir("generated/web"))
    }
}

// Copie dist/ (build web) dans les ressources de l'application. Echoue clairement
// si le build web manque, plutot que de produire une application vide.
val copyWeb by tasks.registering(Copy::class) {
    val dist = rootProject.projectDir.resolve("../dist")
    from(dist)
    into(layout.buildDirectory.dir("generated/web/web"))
    doFirst {
        require(dist.resolve("index.html").exists() && dist.resolve("widget.html").exists()) {
            "dist/ est absent ou incomplet : lancer `npm run build` a la racine du depot."
        }
    }
}
tasks.matching { it.name.startsWith("merge") && it.name.endsWith("Assets") }.configureEach {
    dependsOn(copyWeb)
}
// Le lint lit le meme dossier (les ressources font partie de ce qu'il analyse) : Gradle refuse de le lancer
// sans dependance dite, quelle que soit la tache (analyse, modele, rapport).
tasks.matching { it.name.lowercase().contains("lint") }.configureEach {
    dependsOn(copyWeb)
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.work:work-runtime-ktx:2.9.1")
    implementation("androidx.glance:glance-appwidget:1.1.1")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")

    testImplementation("junit:junit:4.13.2")

    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.work:work-testing:2.9.1")
}
