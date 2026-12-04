plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// Optional: point at a local llama.cpp checkout (-PmuseLlamaDir=/path) to build offline.
val llamaDir: String = (project.findProperty("museLlamaDir") as String?) ?: ""

android {
    namespace = "com.uberbond.muse"
    compileSdk = 36
    ndkVersion = "28.2.13676358"

    defaultConfig {
        applicationId = "com.uberbond.muse"
        minSdk = 31
        targetSdk = 36
        versionCode = 13
        versionName = "5.4"
        ndk { abiFilters += listOf("arm64-v8a") }
        externalNativeBuild {
            cmake {
                arguments += listOf("-DANDROID_STL=c++_shared", "-DMUSE_LLAMA_DIR=$llamaDir")
                cppFlags += listOf("-std=c++17")
            }
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("debug")
        }
    }
    externalNativeBuild {
        cmake { path = file("src/main/cpp/CMakeLists.txt"); version = "3.31.6" }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures { compose = true }
    testOptions { unitTests { isIncludeAndroidResources = true } }
    packaging { jniLibs { useLegacyPackaging = false } }
}

// Screenshot tests (-PmuseShots=true) run Robolectric offline from build/robolectric-jars, where
// android-all-instrumented-15-robolectric-13954326-i7.jar must be placed (Maven Central / its Google mirror).
tasks.withType<Test>().configureEach {
    systemProperty("robolectric.offline", "true")
    systemProperty("robolectric.dependency.dir", layout.buildDirectory.dir("robolectric-jars").get().asFile.absolutePath)
    systemProperty("museLive", project.findProperty("museLive") ?: "false")
    systemProperty("museBench", project.findProperty("museBench") ?: "false")
    systemProperty("museBenchModel", project.findProperty("museBenchModel") ?: "mistralai/mistral-nemo")
    systemProperty("museBenchChaos", project.findProperty("museBenchChaos") ?: "0.6")
    systemProperty("museBenchTag", project.findProperty("museBenchTag") ?: "")
    systemProperty("museBenchCritic", project.findProperty("museBenchCritic") ?: "")
    systemProperty("museVenice", project.findProperty("museVenice") ?: "false")
    systemProperty("museVeniceCap", project.findProperty("museVeniceCap") ?: "0.06")
    systemProperty("roborazzi.test.record", "true")
    systemProperty("museShots", project.findProperty("museShots") ?: "false")
    systemProperty("musePlugins", project.findProperty("musePlugins") ?: "")
    systemProperty("museMcp", project.findProperty("museMcp") ?: "false")
    testLogging { showStandardStreams = project.hasProperty("museBench") || project.hasProperty("museVenice") }
}

kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }

dependencies {
    val bom = platform("androidx.compose:compose-bom:2026.03.00")
    implementation(bom)
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.activity:activity-compose:1.12.2")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.10.0")
    implementation("androidx.biometric:biometric:1.1.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.11.0")
    // PDF text extraction (Apache-2.0)
    implementation("com.tom-roush:pdfbox-android:2.0.27.0")
    implementation("com.anthropic:anthropic-java:3.8.0")
    testImplementation("junit:junit:4.13.2")
    // screenshot tests: real Compose UI rendered on the JVM
    testImplementation("org.robolectric:robolectric:4.16")
    testImplementation(bom)
    testImplementation("androidx.compose.ui:ui-test-junit4")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
    testImplementation("io.github.takahirom.roborazzi:roborazzi:1.50.0")
    testImplementation("io.github.takahirom.roborazzi:roborazzi-compose:1.50.0")
    testImplementation("org.json:json:20250517")
}
