import os
import numpy as np
import onnxruntime as ort
from PIL import Image


class ONNXDetector:
    def __init__(self, model_path):
        options = ort.SessionOptions()
        options.intra_op_num_threads = max(1, int(os.getenv("ONNX_THREADS", "1")))
        options.inter_op_num_threads = 1
        options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
        options.enable_cpu_mem_arena = False
        options.enable_mem_pattern = False

        self.session = ort.InferenceSession(
            model_path,
            sess_options=options,
            providers=["CPUExecutionProvider"],
        )
        self.input_name = self.session.get_inputs()[0].name
        self.names = {0: "hardhat", 1: "no_hardhat"}
        self.size = 640

    def detect(self, image_path):
        if isinstance(image_path, Image.Image):
            image = image_path.convert("RGB")
        else:
            with Image.open(image_path) as source:
                image = source.convert("RGB")

        width, height = image.size
        scale = min(self.size / width, self.size / height)

        new_width = max(1, round(width * scale))
        new_height = max(1, round(height * scale))

        resized = image.resize(
            (new_width, new_height),
            Image.Resampling.BILINEAR,
        )

        pad_x = (self.size - new_width) // 2
        pad_y = (self.size - new_height) // 2

        canvas = Image.new(
            "RGB", (self.size, self.size), (114, 114, 114)
        )
        canvas.paste(resized, (pad_x, pad_y))

        tensor = np.asarray(canvas, dtype=np.float32) / 255.0
        tensor = np.ascontiguousarray(
            tensor.transpose(2, 0, 1)[None]
        )

        output = self.session.run(
            None, {self.input_name: tensor}
        )[0]

        rows = output[0].T
        scores = rows[:, 4:6]
        classes = scores.argmax(axis=1)
        confidence = scores.max(axis=1)

        valid = np.isfinite(rows).all(axis=1)
        valid &= confidence >= 0.25
        valid &= confidence <= 1.0

        rows = rows[valid]
        classes = classes[valid]
        confidence = confidence[valid]

        if not len(rows):
            return []

        boxes = np.empty((len(rows), 4), dtype=np.float32)
        boxes[:, 0] = rows[:, 0] - rows[:, 2] / 2
        boxes[:, 1] = rows[:, 1] - rows[:, 3] / 2
        boxes[:, 2] = rows[:, 0] + rows[:, 2] / 2
        boxes[:, 3] = rows[:, 1] + rows[:, 3] / 2

        boxes[:, [0, 2]] = (boxes[:, [0, 2]] - pad_x) / scale
        boxes[:, [1, 3]] = (boxes[:, [1, 3]] - pad_y) / scale

        boxes[:, [0, 2]] = boxes[:, [0, 2]].clip(0, width)
        boxes[:, [1, 3]] = boxes[:, [1, 3]].clip(0, height)

        detections = []

        for class_id, name in self.names.items():
            indices = np.where(classes == class_id)[0]
            indices = indices[np.argsort(confidence[indices])[::-1]]

            while len(indices) and len(detections) < 300:
                index = indices[0]
                x1, y1, x2, y2 = map(float, boxes[index])

                if x2 > x1 and y2 > y1:
                    detections.append({
                        "class_id": class_id,
                        "class": name,
                        "class_name": name,
                        "confidence": float(confidence[index]),
                        "x": (x1 + x2) / 2,
                        "y": (y1 + y2) / 2,
                        "width": x2 - x1,
                        "height": y2 - y1,
                        "xyxy": [x1, y1, x2, y2],
                    })

                rest = indices[1:]
                if not len(rest):
                    break

                other = boxes[rest]
                intersection = (
                    np.maximum(0, np.minimum(x2, other[:, 2])
                               - np.maximum(x1, other[:, 0]))
                    * np.maximum(0, np.minimum(y2, other[:, 3])
                                 - np.maximum(y1, other[:, 1]))
                )

                area = max(0, x2 - x1) * max(0, y2 - y1)
                other_area = (
                    np.maximum(0, other[:, 2] - other[:, 0])
                    * np.maximum(0, other[:, 3] - other[:, 1])
                )

                iou = intersection / np.maximum(
                    area + other_area - intersection, 1e-7
                )

                indices = rest[iou <= 0.45]

        return sorted(
            detections,
            key=lambda item: item["confidence"],
            reverse=True,
        )