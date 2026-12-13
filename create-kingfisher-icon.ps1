$python = @'
from PIL import Image, ImageDraw, ImageFilter
from pathlib import Path

root = Path.cwd()
png_path = root / "kingfisher-icon.png"
ico_path = root / "kingfisher-icon.ico"

size = 512
img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
draw = ImageDraw.Draw(img)

teal_dark = (13, 79, 92, 255)
teal = (31, 122, 140, 255)
teal_light = (54, 182, 170, 255)
gold = (233, 196, 106, 255)
ink = (24, 32, 35, 255)
white = (255, 255, 255, 255)

shadow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
shadow_draw = ImageDraw.Draw(shadow)
shadow_draw.ellipse((56, 64, 456, 464), fill=(21, 50, 58, 72))
shadow = shadow.filter(ImageFilter.GaussianBlur(18))
img.alpha_composite(shadow)

draw.ellipse((68, 56, 444, 432), fill=(244, 250, 248, 255))
draw.ellipse((84, 72, 428, 416), outline=(215, 232, 228, 255), width=6)

draw.polygon([(132, 272), (196, 114), (302, 210), (236, 282)], fill=teal)
draw.polygon([(154, 258), (202, 150), (274, 214), (226, 260)], fill=teal_light)

draw.ellipse((178, 170, 372, 328), fill=teal_dark)
draw.ellipse((190, 178, 362, 320), fill=teal)
draw.ellipse((206, 226, 358, 322), fill=teal_light)
draw.ellipse((250, 238, 344, 306), fill=gold)
draw.ellipse((232, 214, 314, 280), fill=gold)

draw.polygon([(328, 196), (432, 154), (430, 186), (350, 224)], fill=teal_dark)
draw.polygon([(334, 202), (418, 169), (416, 184), (356, 214)], fill=(26, 103, 119, 255))

draw.polygon([(196, 290), (152, 396), (216, 380), (248, 298)], fill=teal_dark)
draw.polygon([(204, 296), (172, 380), (216, 370), (242, 302)], fill=teal)

draw.ellipse((268, 188, 326, 246), fill=white)
draw.ellipse((284, 202, 316, 234), fill=ink)
draw.ellipse((292, 208, 302, 218), fill=white)

draw.polygon([(208, 176), (256, 136), (304, 170), (244, 198)], fill=(22, 97, 112, 255))
draw.polygon([(214, 182), (252, 152), (292, 176), (244, 196)], fill=(78, 206, 188, 200))
draw.ellipse((250, 266, 286, 290), fill=(245, 214, 135, 235))
draw.ellipse((110, 356, 402, 412), fill=(31, 122, 140, 30))

img.save(png_path)
img.save(ico_path, sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])

print(f"Kingfisher PNG icon created: {png_path}")
print(f"Kingfisher ICO icon created: {ico_path}")
'@

$python | python -
