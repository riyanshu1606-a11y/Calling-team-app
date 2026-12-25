import java.util.Base64

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val releaseStoreFile = layout.buildDirectory.file("ryn-release-key.jks")
val releaseStoreBase64 = providers.environmentVariable("ANDROID_KEYSTORE_BASE64").orNull
val releaseStorePassword = providers.environmentVariable("ANDROID_KEYSTORE_PASSWORD").orNull
val releaseKeyAlias = providers.environmentVariable("ANDROID_KEY_ALIAS").orNull
val releaseKeyPassword = providers.environmentVariable("ANDROID_KEY_PASSWORD").orNull

if (!releaseStoreBase64.isNullOrBlank()) {
    val decoded = Base64.getDecoder().decode(releaseStoreBase64)
    releaseStoreFile.get().asFile.writeBytes(decoded)
}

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
            if (!releaseStoreBase64.isNullOrBlank()) {
                storeFile = releaseStoreFile.get().asFile
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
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