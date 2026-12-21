idf_component_register(
    SRCS "bench.cpp" "camera.cpp" "inference.cpp" "fusion.cpp" "autonomous.cpp" "demo_queue.cpp" "journal.cpp" "../core/monitor.cpp"
    INCLUDE_DIRS "../core"
    PRIV_REQUIRES esp_psram esp_timer esp_driver_uart spi_flash esp_app_format esp_hw_support nvs_flash mbedtls
)

set(inputs "${CMAKE_CURRENT_BINARY_DIR}/bench_inputs.hpp")
set(generator "${CMAKE_CURRENT_SOURCE_DIR}/../tools/bench_inputs.py")
add_custom_command(OUTPUT "${inputs}"
    COMMAND "${PYTHON}" "${generator}" "${inputs}"
    DEPENDS "${generator}" "../fixtures/calibration-demo.json" "../../../contracts/fixtures/observations.json"
    VERBATIM)
target_sources(${COMPONENT_LIB} PRIVATE "${inputs}")
target_include_directories(${COMPONENT_LIB} PRIVATE "${CMAKE_CURRENT_BINARY_DIR}")

set(model "${CMAKE_CURRENT_BINARY_DIR}/bench_model.hpp")
set(exporter "${CMAKE_CURRENT_SOURCE_DIR}/../tools/bench_model.py")
add_custom_command(OUTPUT "${model}"
    COMMAND "${PYTHON}" "${exporter}" "${model}"
    DEPENDS "${exporter}" "../fixtures/patch-v1.json" "../fixtures/patch-v1.tflite"
    VERBATIM)
target_sources(${COMPONENT_LIB} PRIVATE "${model}")
