plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val releaseStorePath = providers.environmentVariable("ANDROID_KEYSTORE_PATH").orNull
val releaseStorePassword = providers.environmentVariable("ANDROID_KEYSTORE_PASSWORD").orNull
val releaseKeyAlias = providers.environmentVariable("ANDROID_KEY_ALIAS").orNull
val releaseKeyPassword = providers.environmentVariable("ANDROID_KEY_PASSWORD").orNull

android {
    namespace = "com.rynpay.assistant"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.rynpay.assistant"
        minSdk = 26
        targetSdk = 35
        versionCode = 6
        versionName = "2.0.0"
    }

    signingConfigs {
        create("release") {
            require(!releaseStorePath.isNullOrBlank()) { "ANDROID_KEYSTORE_PATH is missing" }
            require(!releaseStorePassword.isNullOrBlank()) { "ANDROID_KEYSTORE_PASSWORD is missing" }
            require(!releaseKeyAlias.isNullOrBlank()) { "ANDROID_KEY_ALIAS is missing" }
            require(!releaseKeyPassword.isNullOrBlank()) { "ANDROID_KEY_PASSWORD is missing" }
            val keystore = file(releaseStorePath)
            require(keystore.isFile) { "Release keystore file does not exist: $releaseStorePath" }
            storeFile = keystore
            storePassword = releaseStorePassword
            keyAlias = releaseKeyAlias
            keyPassword = releaseKeyPassword
        }
    }

    buildTypes {
        getByName("release") {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("androidx.core:core-ktx:1.15.0")
}
