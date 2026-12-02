#include <jni.h>
#include <mutex>
#include <string>
#include <vector>
#include "engine.h"

static MuseEngine g_engine;
static std::mutex g_mu;

static std::string str(JNIEnv * env, jstring s) {
    const char * c = env->GetStringUTFChars(s, nullptr);
    std::string r(c);
    env->ReleaseStringUTFChars(s, c);
    return r;
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_uberbond_muse_NativeEngine_nativeLoad(JNIEnv * env, jobject, jstring path, jint nctx, jint threads) {
    std::lock_guard<std::mutex> lk(g_mu);
    return env->NewStringUTF(g_engine.load(str(env, path), nctx, threads).c_str());
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_uberbond_muse_NativeEngine_nativeDescribe(JNIEnv * env, jobject) {
    std::lock_guard<std::mutex> lk(g_mu);
    return env->NewStringUTF(g_engine.loaded() ? g_engine.description().c_str() : "");
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_uberbond_muse_NativeEngine_nativeGenerate(JNIEnv * env, jobject, jobjectArray roles, jobjectArray contents,
                                                   jfloatArray params, jobjectArray banned, jint maxTokens, jint seed, jobject callback) {
    std::lock_guard<std::mutex> lk(g_mu);
    std::vector<MuseMessage> msgs;
    jsize n = env->GetArrayLength(roles);
    for (jsize i = 0; i < n; ++i) {
        auto r = (jstring) env->GetObjectArrayElement(roles, i);
        auto c = (jstring) env->GetObjectArrayElement(contents, i);
        msgs.push_back({str(env, r), str(env, c)});
        env->DeleteLocalRef(r); env->DeleteLocalRef(c);
    }
    jfloat * p = env->GetFloatArrayElements(params, nullptr);
    MuseSampling s;
    s.temperature = p[0]; s.min_p = p[1]; s.top_p = p[2]; s.xtc_probability = p[3];
    s.xtc_threshold = p[4]; s.repeat_penalty = p[5]; s.presence_penalty = p[6];
    if (env->GetArrayLength(params) >= 11) {
        s.dry_multiplier = p[7]; s.dry_base = p[8]; s.dry_allowed_length = (int) p[9]; s.top_n_sigma = p[10];
    }
    env->ReleaseFloatArrayElements(params, p, JNI_ABORT);
    s.max_tokens = maxTokens;
    for (jsize i = 0, nb = banned ? env->GetArrayLength(banned) : 0; i < nb; ++i) {
        auto b = (jstring) env->GetObjectArrayElement(banned, i);
        s.banned.push_back(str(env, b));
        env->DeleteLocalRef(b);
    }
    s.seed = seed < 0 ? 0xFFFFFFFF : (unsigned) seed;

    jclass cls = env->GetObjectClass(callback);
    jmethodID onText = env->GetMethodID(cls, "onText", "([B)Z");
    std::string err = g_engine.generate(msgs, s, [&](const std::string & t) {
        jbyteArray arr = env->NewByteArray((jsize) t.size());
        env->SetByteArrayRegion(arr, 0, (jsize) t.size(), (const jbyte *) t.data());
        jboolean keep = env->CallBooleanMethod(callback, onText, arr);
        env->DeleteLocalRef(arr);
        if (env->ExceptionCheck()) { env->ExceptionClear(); return false; }
        return keep == JNI_TRUE;
    });
    return env->NewStringUTF(err.c_str());
}

extern "C" JNIEXPORT jint JNICALL
Java_com_uberbond_muse_NativeEngine_nativeBacktracks(JNIEnv *, jobject) {
    std::lock_guard<std::mutex> lk(g_mu);
    return g_engine.last_backtracks();
}
