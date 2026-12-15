# 800 MB of list: far past the 64 MB limit
a, b = map(int, input().split())
x = [a] * (10 ** 8)
print(a + b + x[0] - a)
