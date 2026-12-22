cmake_minimum_required(VERSION 3.22)
project(muse C CXX)
set(CMAKE_CXX_STANDARD 17)

set(GGML_SYSTEM_ARCH "ARM")
set(GGML_CPU_KLEIDIAI ON CACHE BOOL "" FORCE)
set(GGML_OPENMP ON CACHE BOOL "" FORCE)
set(LLAMA_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_TOOLS OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_SERVER OFF CACHE BOOL "" FORCE)
set(LLAMA_CURL OFF CACHE BOOL "" FORCE)

if(MUSE_LLAMA_DIR)
    add_subdirectory(${MUSE_LLAMA_DIR} llama)
else()
    include(FetchContent)
    # Pinned llama.cpp revision the engine was written and tested against.
    FetchContent_Declare(llama GIT_REPOSITORY https://github.com/ggml-org/llama.cpp.git
                               GIT_TAG ee4671584cbb7da8a281e7ee846c61083fb63f58)
    FetchContent_MakeAvailable(llama)
endif()

add_library(muse SHARED engine.cpp jni.cpp)
target_link_libraries(muse llama android log)
