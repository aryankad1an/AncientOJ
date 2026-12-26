def generate(rnd):
    # random piles give -1 two times out of three,
    # so here c is moved up until the sum divides by 3
    t = 10000
    print(t)
    for _ in range(t):
        a = rnd.randint(0, 10 ** 9)
        b = rnd.randint(0, 10 ** 9)
        c = rnd.randint(0, 10 ** 9 - 2)
        while (a + b + c) % 3 != 0:
            c += 1
        print(a, b, c)
