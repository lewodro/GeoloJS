# Optional surfaces

The WebP tiles are synthetic materials from Max Liebscher's MIT-licensed [procedural rocks project](https://github.com/maxliebscher/threejs-procedural-rocks-cliffs/tree/94629eade34721599755b22243a5b3766f59fa98/public/assets/rock-materials). Original albedos were generated on 2026-08-28. The upstream project derived the tangent-space normals and roughness. The repeats are 1.20 m for sandstone, 1.10 m for limestone and 1.15 m for granite.

[Rock Pitted Mossy](https://polyhaven.com/a/rock_pitted_mossy) is a separate 1.00 × 1.00 m scan by Dimitrios Savva and Rico Cilliers, released under [CC0 1.0](https://polyhaven.com/license). The two original linear JPEGs are the [OpenGL normal](https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/rock_pitted_mossy/rock_pitted_mossy_nor_gl_1k.jpg) and [height map](https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/rock_pitted_mossy/rock_pitted_mossy_disp_1k.jpg).

[Rock Face](https://polyhaven.com/a/rock_face) is a 2.38 × 2.38 m scan photographed by Greg Zaal and processed by Dario Barresi, released under [CC0 1.0](https://polyhaven.com/license). The [asset record](https://api.polyhaven.com/info/rock_face) gives the measured tile dimensions in millimetres. The example uses the unmodified 1K [diffuse](https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/rock_face/rock_face_diff_1k.jpg), [OpenGL normal](https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/rock_face/rock_face_nor_gl_1k.jpg) and [roughness](https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/rock_face/rock_face_rough_1k.jpg) maps.

The material manifest lists the runtime files. The npm package excludes all texture files.
